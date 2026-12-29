"""The demo's deploy script starts the tested image, keeps the media mount and rolls back; Docker is faked."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

DEMO = Path(__file__).parents[1] / 'demo'
REPO = 'ghcr.io/natezimm/rabbit-ears'
NEW_ARGS = ('b' * 40, 'sha256:' + 'c' * 64)
NEW = f'{REPO}:{NEW_ARGS[0]}@{NEW_ARGS[1]}'
OLD = f'{REPO}:{"a" * 40}@sha256:{"d" * 64}'
FILES = ('compose.yaml', 'compose.media.yaml', 'storage.py', 'verify-demo-release.py')

# Logs each call with the image compose would start. FAIL_IMAGE names an image that never turns healthy.
DOCKER = '''#!/usr/bin/env bash
echo "docker $* [${RABBIT_EARS_IMAGE:-}]" >> "$LOG"
[ "$1" != pull ] || [ -z "${FAIL_PULL:-}" ] || exit 1
[[ "$*" != *" up "* ]] || echo "$RABBIT_EARS_IMAGE" > "$LOG.running"
'''
CURL = '''#!/usr/bin/env bash
[ "$(cat "$LOG.running")" != "${FAIL_IMAGE:-none}" ]
'''
PYTHON = '''#!/usr/bin/env bash
echo "python3 $*" >> "$LOG"
[[ "$*" != *verify* ]] || [ -z "${FAIL_VERIFY:-}" ]
'''


def up(folder, image, media=True):
    override = f' -f {folder}/compose.media.yaml' if media else ''
    return f'docker compose --project-directory . -f {folder}/compose.yaml{override} up -d --no-build [{image}]'


class DemoDeployTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name) / 'rabbit-ears-demo'
        (self.root / 'incoming').mkdir(parents=True)
        shutil.copy(DEMO / 'deploy.sh', self.root / 'incoming')
        for name in FILES:
            (self.root / 'incoming' / name).write_text('new')
        self.bin = Path(folder.name) / 'bin'
        self.bin.mkdir()
        for name, body in {'docker': DOCKER, 'curl': CURL, 'python3': PYTHON, 'sleep': '#!/bin/sh\n'}.items():
            (self.bin / name).write_text(body)
            (self.bin / name).chmod(0o755)
        self.log = Path(folder.name) / 'log'
        self.env = self.root / '.env'

    def deployed_before(self, env=f'RABBIT_EARS_DEMO_MEDIA=/srv/library-01\nRABBIT_EARS_IMAGE={OLD}\n'):
        self.env.write_text(env)
        for name in FILES:
            (self.root / name).write_text('old')

    def deploy(self, *args, **extra):
        self.log.unlink(missing_ok=True)
        env = {**os.environ, 'PATH': f'{self.bin}:{os.environ["PATH"]}', 'LOG': str(self.log), **extra}
        result = subprocess.run(['bash', str(self.root / 'incoming/deploy.sh'), *(args or NEW_ARGS)], env=env,
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        self.calls = self.log.read_text().splitlines() if self.log.exists() else []
        self.ups = [call for call in self.calls if ' up ' in call]
        return result

    def test_starts_the_tested_image_with_the_media_mount_and_never_builds(self):
        self.deployed_before(f'RABBIT_EARS_DEMO_MEDIA=/srv/library-01 # current\nRABBIT_EARS_IMAGE={OLD}\nKEEP=me')
        result = self.deploy()
        self.assertEqual(result.returncode, 0, result.stdout)
        self.assertEqual(self.ups, [up('incoming', NEW)])
        self.assertEqual(self.env.read_text(),
                         f'RABBIT_EARS_DEMO_MEDIA=/srv/library-01 # current\nKEEP=me\nRABBIT_EARS_IMAGE={NEW}\n')
        self.assertEqual((self.root / 'compose.yaml').read_text(), 'new')
        self.assertIn('python3 incoming/verify-demo-release.py --base-url http://127.0.0.1:8620 '
                      '--media-root /srv/library-01', self.calls)
        self.assertEqual(self.calls[-1], 'python3 storage.py cleanup')

    def test_an_empty_media_setting_runs_the_generated_clips(self):
        for value in ('', ' # pulled on Monday'):
            with self.subTest(value=value):
                self.env.write_text(f'RABBIT_EARS_DEMO_MEDIA={value}\nRABBIT_EARS_DEMO_PORT=9000\n')
                self.assertEqual(self.deploy().returncode, 0)
                self.assertEqual(self.ups, [up('incoming', NEW, media=False)])
                self.assertIn('python3 incoming/verify-demo-release.py --base-url http://127.0.0.1:9000', self.calls)

    def test_refuses_to_guess_when_the_media_setting_is_missing(self):
        for text in (None, 'RABBIT_EARS_DEMO_PORT=8620\n'):
            with self.subTest(env=text):
                if text:
                    self.env.write_text(text)
                result = self.deploy()
                self.assertNotEqual(result.returncode, 0)
                self.assertIn('RABBIT_EARS_DEMO_MEDIA', result.stdout)
                self.assertEqual(self.calls, [])

    def test_a_failed_pull_changes_nothing(self):
        self.deployed_before()
        before = self.env.read_text()
        self.assertNotEqual(self.deploy(FAIL_PULL='1').returncode, 0)
        self.assertEqual(self.ups, [])
        self.assertEqual(self.env.read_text(), before)

    def test_rolls_back_the_image_and_the_compose_files_together(self):
        for extra in ({'FAIL_IMAGE': NEW}, {'FAIL_VERIFY': '1'}):
            with self.subTest(**extra):
                self.deployed_before()
                before = self.env.read_text()
                result = self.deploy(**extra)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(f'Rolled back to {OLD}', result.stdout)
                self.assertEqual(self.ups, [up('incoming', NEW), up('.', OLD)])
                # Untouched, so a deploy cut off before this point also leaves the last good version recorded.
                self.assertEqual(self.env.read_text(), before)
                self.assertEqual((self.root / 'compose.yaml').read_text(), 'old')
                self.assertNotIn('python3 storage.py cleanup', self.calls)

    def test_the_first_deploy_rolls_back_to_the_image_built_on_the_server(self):
        self.env.write_text('RABBIT_EARS_DEMO_MEDIA=/srv/library-01\n')
        self.assertNotEqual(self.deploy(FAIL_IMAGE=NEW).returncode, 0)
        self.assertEqual(self.ups[-1], up('incoming', 'rabbit-ears'))

    def test_still_rolls_back_when_the_connection_drops(self):
        self.deployed_before()
        env = {**os.environ, 'PATH': f'{self.bin}:{os.environ["PATH"]}', 'LOG': str(self.log), 'FAIL_IMAGE': NEW}
        read, write = os.pipe()
        os.close(read)
        try:
            subprocess.run(['bash', str(self.root / 'incoming/deploy.sh'), *NEW_ARGS], env=env,
                           stdout=write, stderr=write)
        finally:
            os.close(write)
        self.assertIn(up('.', OLD), self.log.read_text())

    def test_a_paused_demo_stays_as_it_is(self):
        self.deployed_before('RABBIT_EARS_DEMO_MEDIA=/srv/library-01\nRABBIT_EARS_DEPLOYS=off\n')
        result = self.deploy()
        self.assertEqual(result.returncode, 0)
        self.assertIn('paused', result.stdout)
        self.assertEqual(self.calls, [])

    def test_rejects_anything_but_a_full_commit_and_digest(self):
        self.deployed_before()
        sha, digest = NEW_ARGS
        for args in (('latest',), (sha,), (sha, 'sha256:short'), (f'{sha};id', digest)):
            with self.subTest(args=args):
                self.assertNotEqual(self.deploy(*args).returncode, 0)
                self.assertEqual(self.calls, [])


if __name__ == '__main__':
    unittest.main()
