# The demo site

The public demo runs the [`Dockerfile`](../Dockerfile) at the repository root:
the whole app in one container, in demo mode, with clips generated at build
time. Every visitor gets a TV of their own and nothing is saved, so it needs no
volume. CI builds and smoke-tests the image on every change, including a disposable read-only mount containing an approved generated fixture. No third-party video is downloaded or added to the image.

## How an update reaches the site

GitHub builds the image and the VM only downloads and starts it, because a build
on the VM takes the memory and CPU its other sites need
([ADR 0007](../docs/adr/0007-github-builds-the-demo.md)). After every merge to `main`,
once all of [CI](../.github/workflows/ci.yml) passes:

1. `publish` tags the image CI tested in `ghcr.io/natezimm/rabbit-ears`, by commit.
2. `deploy` copies the compose files and scripts to `~/rabbit-ears-demo/incoming` on the VM
   and runs [`deploy.sh`](deploy.sh). It starts the image with the media mount
   named in `~/rabbit-ears-demo/.env`, then checks its health and runs the
   [release verifier](../scripts/verify-demo-release.py). If both pass, the new files
   and image become the ones in `~/rabbit-ears-demo`. If either fails, it
   starts the previous ones again and the job goes red.
3. [`storage.py`](storage.py) removes Rabbit Ears images, untagged images and build
   cache more than 7 days old, and media releases more than 7 days old other than
   the active one, the newest before it and any newer one staged for the next
   switch. `python3 storage.py plan` lists what it would remove. The deploy user needs write access to the media
   releases folder to remove those.

The switch restarts the container, so anyone watching gets a new TV a few
seconds later.

**To go back to an earlier version,** open its run in Actions, CI, and re-run its
`deploy` job. GitHub allows that for 30 days; after that, revert the change on `main`.

**To pause deploys,** add `RABBIT_EARS_DEPLOYS=off` to `~/rabbit-ears-demo/.env`. Remove it to resume.

## One-time setup

These steps assume a Linux VM with Docker (with the compose plugin), Python 3 and
nginx, and a domain or subdomain pointed at it. Until the secrets in step 2 exist, `deploy`
skips with a notice.

1. On the VM, as the user GitHub will sign in as (it must be in the `docker` group),
   give the demo its folder and settings:

   ```bash
   mkdir -p ~/rabbit-ears-demo
   echo 'RABBIT_EARS_DEMO_MEDIA=' > ~/rabbit-ears-demo/.env   # empty: the generated clips
   chmod 600 ~/rabbit-ears-demo/.env
   ```

   **Moving from a build on the VM?** Move the settings the demo already uses instead, so
   it keeps its videos. The running container is replaced in place at the first deploy:

   ```bash
   mkdir -p ~/rabbit-ears-demo
   mv ~/rabbit-ears/demo/.env ~/rabbit-ears-demo/.env
   chmod 600 ~/rabbit-ears-demo/.env
   grep RABBIT_EARS_DEMO_MEDIA ~/rabbit-ears-demo/.env   # must print the media folder
   ```

2. Still on the VM, make a key for GitHub:

   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/rabbitears_deploy -N "" -C rabbitears-deploy
   cat ~/.ssh/rabbitears_deploy.pub >> ~/.ssh/authorized_keys
   cat ~/.ssh/rabbitears_deploy                                        # GCP_SSH_KEY
   read -r -p 'VM external IP: ' DEPLOY_HOST
   awk -v host="$DEPLOY_HOST" '{print host, $1, $2}' /etc/ssh/ssh_host_ed25519_key.pub   # GCP_KNOWN_HOSTS
   rm ~/.ssh/rabbitears_deploy                                         # once the secret is saved
   ```

   In GitHub, open **Settings, Environments** and `production`. If it is not there yet, make it
   with **New environment**; a first CI run on `main` creates it, but without any limits. Under
   **Deployment branches and tags** choose **Selected branches and tags** and add `main`,
   then add these **environment secrets**:

   | Secret | Value |
   | --- | --- |
   | `GCP_HOST` | the VM's static external IP |
   | `GCP_USER` | the user from step 1 |
   | `GCP_SSH_KEY` | the private key printed above, all of it |
   | `GCP_KNOWN_HOSTS` | the line `awk` printed; the deploy refuses to run without it |

3. Deploy: in Actions, open the latest CI run on `main` and choose **Re-run all jobs**,
   or merge anything. Then, on the VM:

   ```bash
   curl http://127.0.0.1:8620/api/health    # {"status":"on the air"}
   curl http://127.0.0.1:8620/health        # each check: library, player
   ```

4. On a new server, add [`nginx.conf`](nginx.conf) as a site, with your domain as `server_name`,
   then reload nginx and turn on HTTPS:

   ```bash
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot --nginx -d rabbitears.example.com
   ```

   The two `Upgrade`/`Connection` lines matter: the TV and remote use a
   WebSocket. With Caddy instead of nginx, `reverse_proxy 127.0.0.1:8620`
   handles WebSockets and HTTPS by itself. The VM's firewall must allow HTTP and
   HTTPS (on Google Cloud, the instance's "Allow HTTP/HTTPS traffic" boxes).

To change a setting between deploys, edit `~/rabbit-ears-demo/.env` and run there
`docker compose -f compose.yaml -f compose.media.yaml up -d --no-build`. For the generated
clips, empty `RABBIT_EARS_DEMO_MEDIA=` and leave out `compose.media.yaml`; with the path still set,
the next deploy would mount the library again.

Compose defaults to host port 8620; set `RABBIT_EARS_DEMO_PORT` to change it
and update nginx's upstream to match. The container still listens on 8080.

## Use real content

Select footage produced from 1980 through 1999, with clear picture quality and
audible original sound. Verify the exact video and soundtrack before release.

[real-media.md](real-media.md) covers the source/rights manifest, laptop-side
preparation, read-only library mount, credits, and rollback. No application
rebuild is needed to replace media. When using
the media override, include both Compose files in commands you run by hand; `deploy.sh`
does so itself. Use the [release checklist](release-checklist.md) to stage a new library in its own directory, run the [release verifier](../scripts/verify-demo-release.py) and roll back without disturbing the other apps on the VM. The [implementation plan](../docs/archive/channel-and-demo-plan.md) covers this
and the home channel editor. The rights workflow is in
[media rights](../docs/media-rights.md).

## Shared broadcast schedule

Demo Live channels with known durations use a repeating, UTC-anchored playlist:
new visitors and returning viewers join the same scheduled program position.
Channel, volume, mute and power controls remain isolated per visitor room.
`Box__Demo__SynchronizedBroadcast=false` restores the per-room shuffle. Home
playback is unchanged.

## Size

Running, the container idles at about 25 MB of memory and measured about 45 MB
with 30 visitors each on their own TV (measured before the current room cap);
`compose.yaml` caps it at 256 MB. Idle TVs are switched off after 5 minutes
(`Box:Demo:IdleMinutes`) and at most 10 run at once (`Box:Demo:MaxTvs`); see
[protection.md](protection.md) for the other limits. The image is about 450 MB
on disk. Each visitor streams video at up to about 1.2 Mbit/s,
and that transfer is the main cost on a metered VM.

## Try it locally

```bash
docker build -t rabbit-ears . && docker run --rm -p 8080:8080 rabbit-ears
```

Then open <http://localhost:8080>.

## Resource protection

The demo has bounded local tape loading, room/connection admission and hosted-media
traffic. See [limits and deployment checks](protection.md) before rolling out the
trial CPU/PID budgets on a shared VM.
