<img src="assets/icon.svg" width="64" height="64" alt="">

# Variables to Text Styles

A Figma plugin that creates text styles from your typography variables and leaves them linked. Change a variable and the style changes with it.

Figma lets you store typography as variables (family, weight, size, line height, letter spacing), but it has no way to turn them into text styles in bulk. Doing it by hand means opening every style and binding its five properties one by one. This plugin reads the variables and does the binding for you.

Status: v1, in testing.

## How it works

1. **Variables.** Choose the variable collection. The plugin matches the five properties by name. If it finds all five, it goes straight to the review; if not, you pick the missing ones from a list of the variables that exist in the file.
2. **Review.** Every style is shown in its own typeface with its real values, marked as new or already existing. Groups that are missing a property are listed with what is missing and are left out.
3. **Done.** A report per style: created, linked, kept or failed, with the reason.

If some styles already exist, you choose whether to leave them as they are or link them too. Linking keeps the style and binds its five properties to the variables. The button always says how many styles it is about to create.

## What it expects

Variables grouped by style, with the property as the last segment of the name:

```
Display/displaySmall/fontFamily
Display/displaySmall/fontWeight
Display/displaySmall/fontSize
Display/displaySmall/lineHeight
Display/displaySmall/letterSpacing
```

The group (`Display/displaySmall`) becomes the name of the text style. Property names do not have to be these exact ones: anything that reads like `family`, `weight`, `size`, `leading` or `tracking` is detected, and the rest can be mapped by hand.

## Limits

- Typography only: it does not touch colour, spacing or effects.
- Local variables only, not variables from a published library.
- With several modes, the preview and the font loading use the first mode. The styles are bound to the variables, so they follow whatever mode is active.
- The preview draws each style in its own font only if that font is installed on your computer. Otherwise it uses the interface font at the same weight. The styles created in Figma are not affected.

## Install

The plugin is not on Figma Community. To run it from this repository you need the Figma desktop app and Node.js.

```
npm install
npm run build
```

Then, in Figma: **Plugins → Development → Import plugin from manifest…** and choose `manifest.json` in this folder.

## Develop

- `code.ts` talks to Figma: reads variables, creates the styles and binds them.
- `ui.html` is the whole interface, in one file with no dependencies.
- `npm run watch` rebuilds `code.js` on every change.
- `dev/preview.html` opens the interface in a browser with sample data, without Figma. Serve the folder (for example `python3 -m http.server`) and add `?case=` with `normal`, `two`, `manual`, `conflicts`, `fail`, `empty` or `error`.
- `assets/` holds the icon: `icon.svg` for documentation and `icon-128.png` for the Community listing.
