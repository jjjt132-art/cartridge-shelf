# Cartridge Shelf

A shelf of 100 original retro-style games, plus NES and Game Boy games added here.

- **Play in a browser:** https://jjjt132-art.github.io/cartridge-shelf/
- **Android app:** https://github.com/jjjt132-art/cartridge-shelf/releases/latest/download/cartridge-shelf.apk
- **Fire TV and Android TV app:** enter the code `1424785` in the Downloader app on the TV (or open `jjjt132-art.github.io/cartridge-shelf/tv`)

## Add a game

**[Upload games here](https://github.com/jjjt132-art/cartridge-shelf/upload/main/upload)**, then commit. They are unzipped, named, tested,
given a cover and genre, and added by themselves. See the [results](upload/README.md).

`.nes`, `.gb`, `.gbc` and `.zip` files work. To choose the genre yourself, upload
into a genre folder such as `Action`. Delete a file to take a game down.
Players see changes the next time they open the shelf, usually within 10 minutes.

For a cover, upload a picture (`.png`, `.jpg` or `.webp`) to the same folder with
the same name as the game, such as `Game Name (Maker).jpg`. Square works best.

## Choose the Top picks

They change by themselves every day. To pin a game to the front of the row, add its name to `picks.txt`.

## Label a demo

A game with "demo" in its file name gets a DEMO label by itself. To label any
other game, add its name on a new line in `demos.txt`.

## Only add games you may share

This repo is public, so uploading a game here is publishing it. Add games whose
licence allows redistribution, or whose maker has said yes. Free to download
does not always mean free to re-share.

## The app

The code is in `app`. The shelf itself is one page, `app/web/index.html`. After changing it, run `npm run update` in `app` and push: phones with the app (1.7.0 or later) download the new page when they next open it. A page that fails to start is dropped and the app goes back to its own copy.

Any other change in `app` makes GitHub build a new APK, which has to be installed by hand.

## Emulators

NES: [jsnes](https://github.com/bfirsh/jsnes) (Apache 2.0). Game Boy: [binjgb](https://github.com/binji/binjgb) (MIT).
