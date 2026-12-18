# 5. Desktop launcher owns the session

Status: accepted

## Context

The Linux box uses systemd and a kiosk session. A Mac or Windows user needs to
run the same television without system services, Linux paths or a separate
frontend.

## Decision

A small .NET desktop launcher starts the API and mpv as child processes of the
signed-in user, on macOS and Windows. It passes paths and listener settings to
the existing API. Linux configuration defaults stay as they were.

- Profile settings and state live outside the release folder. A profile lock
  stops two launchers from writing the same state.
- The API and mpv talk over a private Unix socket in a short directory on a
  Mac, and over a local named pipe with a random name on Windows.
- The launcher starts programs with argument lists, never with shell command
  strings.
- The API listens on loopback only, unless the user turns on LAN access.
  Desktop standby cannot shut down the computer.
- Closing mpv, cancelling the launcher or losing either child ends the session.
  On a Mac, SIGTERM lets the API save. On Windows, a private stdin command or
  EOF stops the API. After a timeout the launcher kills only its own child.
  A failed startup stops the children the same way.
- After a crash the launcher reports the logs and does not relaunch.

## Consequences

The state machine, the mpv player and the browser remote do not change.

A Mac package holds a self-contained API, the launcher and the built web app.
mpv and ffmpeg are installed separately. Signing, notarization, native
installers and autostart are separate work. CI on each platform can test the
processes and the IPC; graphics, sound and system prompts need a manual check
on a Mac.

Windows uses the same JSON protocol over `NamedPipeClientStream`, with
connection attempts that time out and can be cancelled, and anonymous client
impersonation. mpv enforces the pipe's access controls. mpv uses TokenUser as
the owner, while .NET compares TokenOwner, which can be Administrators on an
elevated client. The stdin lifetime, used only by the desktop package, avoids
an HTTP shutdown endpoint and avoids sending console signals to unrelated
processes. Windows x64 CI runs the real package. The ARM64 package is built for
testing in Parallels and has not been tested on ARM hardware.
