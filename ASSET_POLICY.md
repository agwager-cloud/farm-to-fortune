# Asset Policy

## Do not redistribute ripped commercial-game sprites

The Spriters Resource includes both custom work and sprites extracted from commercial games. A downloadable image being visible there does not mean it is licensed for use in another public game.

For Farm to Fortune:

- Do not include Stardew Valley sprite sheets in the Git repository.
- Do not include them in the itch.io upload.
- Do not recolour or slightly edit them and treat them as new assets.
- Do not trace characters, buildings or tiles closely enough to reproduce the original designs.
- Do not use Stardew Valley names, logos, music or sound effects.

## Safe asset sources

Use one of these approaches:

1. Create original pixel art.
2. Commission original pixel art and obtain written commercial/public-distribution rights.
3. Use CC0 assets.
4. Use CC-BY assets and include the required attribution.
5. Purchase an asset pack whose licence explicitly permits browser games and redistribution inside a compiled game.

Always save a copy of the licence and the date you obtained the asset.

## Recommended art direction

It is fine to use broad genre ideas such as:

- Warm farming colours
- Three-quarter top-down perspective
- 16×16 or 32×32 pixel tiles
- Chunky readable food icons
- Four-direction character animation
- Seasonal farms and markets

The actual characters, tiles, buildings, crops and interface should be independently designed.

## File-size workflow

- Keep source art outside `client/public`.
- Export only the final sprite sheets required by the game.
- Remove unused frames.
- Pack related sprites into atlases.
- Use indexed-colour PNG for pixel art.
- Avoid scaling tiny pixel assets into large PNG files.
- Use OGG for music and sound.
- Run `npm --prefix client run audit:assets` before each itch.io build.
