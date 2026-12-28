# RTE Workbench

How much light reaches a detector through a cloud of particles?

The site calculates the direct light (Beer–Lambert) and the light scattered once (single scattering), for a homogeneous medium. Everything runs in the browser. Light scattered twice or more is not calculated.

## Run it

- **Online:** *Settings → Pages*, *Deploy from a branch*, `main`, `/ (root)`.
- **On your computer:** run `python3 -m http.server` in this folder and open http://localhost:8000. Opening `index.html` directly does not work.

An internet connection is needed for the 3D view (three.js) and the fonts.

## Files

| File or folder | Role |
|---|---|
| `index.html` | The page |
| `src` | The program, in TypeScript |
| `src/physics` | Source, detector, medium, particle sizes, Mie theory, phase functions |
| `src/engine` | Beer–Lambert and single scattering |
| `src/display` | Form, plots, 3D view and explanation pages |
| `src/worker.ts` | Runs the calculations in the background |
| `js` | The same program translated into JavaScript, used by the page |

## Change the program

Edit the files in `src`, then translate them again (Node.js is needed):

```
npm install
npm run build
```

## Reference

Nejjari et al., J. Quant. Spectrosc. Radiat. Transfer 350, 109760 (2026). https://doi.org/10.1016/j.jqsrt.2025.109760
