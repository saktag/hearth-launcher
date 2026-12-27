# Hearth

<img src="resources/icon.png" width="96" alt="Hearth logo">

A Minecraft: Java Edition launcher built with Electron, Tailwind CSS and plain JavaScript.
It runs **every** official version — old Alpha/Beta, classics like 1.8.9 and 1.12.2, and the
newest year-based releases (26.x) — side by side.

**Download:** [saktag.github.io/hearth](https://saktag.github.io/hearth) (Windows, macOS, Linux).
Installers are built by [GitHub Actions](.github/workflows/release.yml) from this code.

## Run it

```bash
npm install
npm run dev     # Tailwind watch + Electron
npm start       # build CSS once, then open the app
```

Requires Node.js 20+.

## How old and new versions both work

- **Full version list.** Versions come from Mojang's official manifest. The version picker has
  Releases, Snapshots and Beta & Alpha tabs, plus search.
- **The right Java, automatically.** Each version declares which Java it needs. The launcher
  downloads Mojang's own runtime for it on first launch (checksum-verified) and reuses it later:
  Java 8 for ≤ 1.16, 16/17 for 1.17–1.20.4, 21 for 1.20.5–1.21.x, 25 for 26.x.
  You can point to your own Java in Settings instead.
- **Separate instances.** Each instance has its own game folder (worlds, `options.txt`,
  resource packs), so an old version never breaks a new one's settings. Libraries, assets
  and Java runtimes are shared, so nothing downloads twice.
- **Year-based version fix.** `minecraft-launcher-core` reads "1.**x**" to choose logging/mac
  options, which misreads 26.x. `lib/game.js` supplies those settings explicitly.

## Mods and modpacks

Everything is installed from inside the launcher, using [Modrinth](https://modrinth.com):

- **Mod loaders.** When creating or editing an instance, pick None, Fabric, Quilt, Forge or
  NeoForge and a loader version. It's installed automatically on the next launch.
  Old Forge (1.12.1 and earlier, e.g. 1.8.9) is unpacked directly; newer Forge and NeoForge
  run their official installer in the background.
- **Mods page.** Browse Modrinth filtered to the instance's Minecraft version and loader,
  install with one click (required dependencies come along), turn mods on/off, remove them,
  add your own `.jar` files, and update everything with "Check for updates".
- **Modpacks page.** Install any Modrinth modpack as a new instance, or import a `.mrpack`
  file. "Check for update" moves the pack to the newest stable version for the same
  Minecraft version: files the pack dropped are removed, and your worlds and the mods you
  added yourself are kept.

CurseForge isn't supported: its API requires a private key for every launcher.

## Project layout

```text
main.js           window + IPC handlers
preload.js        the small API the UI is allowed to call (window.launcher)
lib/
  account.js      Microsoft sign-in (MSMC), token encrypted with the OS keychain
  versions.js     Mojang version manifest + version JSON
  java.js         downloads the Java runtime each version needs
  game.js         prepares files and starts Minecraft
  loaders.js      Fabric / Quilt / Forge / NeoForge versions and installs
  modrinth.js     Modrinth API client
  mods.js         per-instance mods: install, toggle, remove, update
  modpacks.js     .mrpack install and update
  store.js        settings + instances (launcher.json)
  net.js          fetch / verified download helpers
resources/
  log4j2.xml      plain-text log config used for 26.x+
src/
  index.html, renderer.js, input.css
```

## Where files go

Everything lives in the app's data folder (`~/.config/agent-launcher` on Linux, kept from the old name; new installs use `~/.config/hearth`):
`launcher.json` (settings/instances), `account.dat` (encrypted sign-in), and `minecraft/`
(`versions`, `libraries`, `assets`, `runtimes`, and `instances/<id>` per instance).

## License

Copyright (C) 2026 Hearth Team. Hearth is free software under the
[GNU General Public License, version 3](LICENSE). It comes with no warranty.

Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.
