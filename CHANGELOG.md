# Changelog

## [0.2.0]

### New

- **Text backgrounds.** A text layer can have a box behind it that follows the length of the text: around all the text, behind each line like a highlighter, or over the whole text area. Choose the colour (or none), the padding on each side and rounded corners. Add an outline on any sides you pick, for example only the bottom for an underline.
- **Zoom and move around in the template editor.** Ctrl+scroll (⌘+scroll on a Mac, or a trackpad pinch) zooms the card at the pointer instead of zooming the whole page. Ctrl+= and Ctrl+− zoom in and out, and Ctrl+0 fits the card to the window. When zoomed in, hold Space and drag (or drag with the middle mouse button, or drag the empty area around the card) to move around. A zoom bar in the corner goes up to 400%, and zoomed cards are redrawn sharp.

### Fixed

- Removing a field in Game settings now also removes its column from `cards.csv`, instead of leaving it behind with a warning. If cards have values in that column, it asks first.
- A column in `cards.csv` that no field uses now has a **Remove this column** button in its sidebar warning, and the warning goes away as soon as the column is gone.

## [0.1.0]

The first release of Cardinal.

- Card templates with a visual layer editor, show-if rules and front and back faces.
- A card spreadsheet with live preview, Excel/CSV/XLSX import and export, icons and keywords.
- Statistics: counts and histograms by any field, with filters.
- A playtest table for 1 to 4 players, deck building, draw odds and a gallery page for playtester ratings.
- Print-ready PDFs with bleed, crop marks and CMYK output, a print check, a cost planner and a test print.
- Downloads for Windows, Mac (Apple silicon) and Linux, each as a windowed app and a browser version.
