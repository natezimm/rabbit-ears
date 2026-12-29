"""Demo storage cleanup keeps a week of releases and Docker leftovers; no VM or Docker needed."""
import importlib.util
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('storage', Path(__file__).parents[1] / 'demo/storage.py')
storage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(storage)

NOW = 2_000_000_000
DAY = 86400


class DemoStorageTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.releases = Path(folder.name) / 'releases'
        self.releases.mkdir()

    def release(self, name, age_days, prepared=True):
        path = self.releases / name
        path.mkdir()
        if prepared:
            (path / '.demo-media.json').write_text('{}')
        stamp = NOW - age_days * DAY
        os.utime(path, (stamp, stamp))
        return path

    def test_retention_is_seven_days(self):
        self.assertEqual(storage.RETENTION_DAYS, 7)

    def test_old_releases_go_but_the_active_and_newest_previous_stay(self):
        active = self.release('library-05', 5)
        self.release('library-04', 20)
        self.release('library-03', 10)
        self.release('library-02', 3)
        self.release('library-01', 40)
        stale = storage.stale_releases(active, NOW)
        # library-03 is the rollback point and library-02 may be staged; the rest are past a week.
        self.assertEqual(sorted(path.name for path in stale), ['library-01', 'library-04'])

    def test_a_staged_newer_release_does_not_take_the_rollback_point(self):
        active = self.release('library-02', 10)
        self.release('library-01', 20)
        self.release('library-03', 30)
        self.release('library-04', 0)
        self.assertEqual([path.name for path in storage.stale_releases(active, NOW)], ['library-03'])

    def test_the_newest_previous_release_is_kept_however_old(self):
        active = self.release('library-02', 1)
        self.release('library-01', 60)
        self.assertEqual(storage.stale_releases(active, NOW), [])

    def test_unprepared_folders_and_links_are_never_removed(self):
        active = self.release('library-03', 1)
        self.release('library-02', 2)
        self.release('notes', 60, prepared=False)
        (self.releases / 'link').symlink_to(self.release('library-01', 60))
        self.assertEqual([path.name for path in storage.stale_releases(active, NOW)], ['library-01'])

    def test_active_release_is_read_from_the_env_file(self):
        env = self.releases.parent / '.env'
        env.write_text(f'RABBIT_EARS_DEMO_PORT=8620\nRABBIT_EARS_DEMO_MEDIA={self.releases}/library-01\n')
        self.assertEqual(storage.active_release(env), self.releases / 'library-01')
        env.write_text('RABBIT_EARS_DEMO_PORT=8620\n')
        self.assertIsNone(storage.active_release(env))
        self.assertIsNone(storage.active_release(self.releases.parent / 'missing.env'))

    def test_docker_cleanup_touches_only_dangling_or_own_images_and_week_old_build_cache(self):
        self.assertEqual(storage.docker_commands(), [
            ['docker', 'image', 'prune', '--force', '--filter', 'until=168h'],
            ['docker', 'image', 'prune', '--all', '--force', '--filter', 'until=168h',
             '--filter', 'label=org.opencontainers.image.source=https://github.com/natezimm/rabbit-ears'],
            ['docker', 'builder', 'prune', '--force', '--filter', 'until=168h'],
        ])

    def test_the_image_carries_the_label_cleanup_looks_for(self):
        dockerfile = (Path(__file__).parents[1] / 'Dockerfile').read_text()
        final_stage = dockerfile[dockerfile.rindex('\nFROM '):]
        self.assertIn(f'LABEL {storage.SOURCE_LABEL}\n', final_stage)

    def test_plan_changes_nothing(self):
        active = self.release('library-03', 1)
        self.release('library-02', 2)
        old = self.release('library-01', 60)
        env = self.releases.parent / '.env'
        env.write_text(f'RABBIT_EARS_DEMO_MEDIA={active}\n')
        with patch.object(storage.subprocess, 'run') as run, patch.object(storage.time, 'time', return_value=NOW):
            storage.main(['plan', '--env', str(env)])
            run.assert_not_called()
            self.assertTrue(old.exists())
            storage.main(['cleanup', '--env', str(env)])
            self.assertEqual(run.call_count, 3)
            self.assertFalse(old.exists())

    def test_a_release_it_cannot_remove_does_not_stop_the_image_cleanup(self):
        active = self.release('library-03', 1)
        self.release('library-02', 2)
        self.release('library-01', 60)
        env = self.releases.parent / '.env'
        env.write_text(f'RABBIT_EARS_DEMO_MEDIA={active}\n')
        with patch.object(storage.subprocess, 'run') as run, patch.object(storage.time, 'time', return_value=NOW), \
                patch.object(storage.shutil, 'rmtree', side_effect=PermissionError('not yours')):
            self.assertEqual(storage.main(['cleanup', '--env', str(env)]), 1)
            self.assertEqual(run.call_count, 3)


if __name__ == '__main__':
    unittest.main()
