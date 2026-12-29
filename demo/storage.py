#!/usr/bin/env python3
"""Free disk on the shared VM after a demo update: old media releases, images and build cache.

    python3 storage.py plan       list what would go, change nothing
    python3 storage.py cleanup    remove it

Keeps the release named in `.env`, the newest release before it (the rollback point), any newer
release (staged for the next switch) and anything younger than a week. Only folders holding a prepared `.demo-media.json` count as releases.
"""
import argparse
from pathlib import Path
import shutil
import subprocess
import sys
import time

RETENTION_DAYS = 7
# Set on the image by the Dockerfile; tells this app's images from the other apps' on the same VM.
SOURCE_LABEL = 'org.opencontainers.image.source=https://github.com/natezimm/rabbit-ears'
DEMO = Path(__file__).resolve().parent


def active_release(env):
    """The library the demo mounts, from RABBIT_EARS_DEMO_MEDIA in demo/.env, or None."""
    if not env.is_file():
        return None
    for line in env.read_text().splitlines():
        if line.startswith('RABBIT_EARS_DEMO_MEDIA='):
            value = line.split('=', 1)[1].strip().strip('"\'')
            return Path(value) if value else None
    return None


def stale_releases(active, now):
    """Releases older than the active one and past the retention window, sparing the newest of them.

    A release newer than the active one may be staged for the next switch, so it is never a target.
    """
    active = active.resolve()
    active_time = active.stat().st_mtime
    older = [path for path in active.parent.iterdir()
             if not path.is_symlink() and path.is_dir() and path.resolve() != active
             and (path / '.demo-media.json').is_file() and path.stat().st_mtime <= active_time]
    older.sort(key=lambda path: path.stat().st_mtime, reverse=True)
    cutoff = now - RETENTION_DAYS * 86400
    # older[0] is the rollback point the release checklist restores.
    return sorted(path for path in older[1:] if path.stat().st_mtime < cutoff)


def docker_commands():
    # Each deploy leaves the replaced image behind under its commit's tag, and a build run here by hand
    # leaves an untagged image and its layers. Docker never prunes an image a container uses, and the
    # label keeps other apps' tagged images out of it, so this is safe on the shared VM.
    until = f'until={RETENTION_DAYS * 24}h'
    return [
        ['docker', 'image', 'prune', '--force', '--filter', until],
        ['docker', 'image', 'prune', '--all', '--force', '--filter', until, '--filter', f'label={SOURCE_LABEL}'],
        ['docker', 'builder', 'prune', '--force', '--filter', until],
    ]


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('action', choices=['plan', 'cleanup'])
    parser.add_argument('--env', type=Path, default=DEMO / '.env')
    args = parser.parse_args(argv)
    apply = args.action == 'cleanup'

    active = active_release(args.env)
    stale = stale_releases(active, time.time()) if active and active.is_dir() else []
    if not active:
        print('No RABBIT_EARS_DEMO_MEDIA set; no media releases to check')
    failed = False
    for path in stale:
        print(f'{"Removing" if apply else "Would remove"} media release {path.name}')
        if apply:
            try:
                shutil.rmtree(path)
            except OSError as error:
                # The images below still have to go, or the disk fills with every deploy.
                failed = True
                print(f'Could not remove {path.name}: {error}')
    for command in docker_commands():
        print(('Running ' if apply else 'Would run ') + ' '.join(command))
        if apply:
            subprocess.run(command, check=True)
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
