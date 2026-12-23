# Cartridge Shelf

A shelf of 60 original retro-style games, plus NES and Game Boy games added here.

- **Play in a browser:** https://jjjt132-art.github.io/cartridge-shelf/
- **Android app:** https://github.com/jjjt132-art/cartridge-shelf/releases/latest/download/cartridge-shelf.apk
- **Fire TV and Android TV app:** open `jjjt132-art.github.io/cartridge-shelf/tv` in the Downloader app on the TV

## Add a game

1. Open a genre folder, such as `Action`.
2. Choose **Add file > Upload files** and add the game.
3. Commit. Players see it the next time they open the shelf, usually within 10 minutes.

Name files like `Game Name (Maker).nes`. The maker shows as the credit.
`.nes`, `.gb`, `.gbc` and `.zip` files work. Delete a file to
take a game down.

For a cover, upload a picture (`.png`, `.jpg` or `.webp`) to the same folder with
the same name as the game, such as `Game Name (Maker).jpg`. Square works best.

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
