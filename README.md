# Guía bibliográfica · *Una pequeña historia de la filosofía* (Nigel Warburton)

Sitio estático navegable generado a partir de `Bibliografia_Warburton.docx` (158 fichas bibliográficas, 215 enlaces externos e índice por los 40 capítulos).

## Estructura

- `index.html`, `styles.css`, `app.js`: aplicación web estática (sin dependencias ni paso de build).
- `data.json`: base estructurada extraída desde el documento Word.
- `scripts/parse_biblio.py`: script reproducible para regenerar `data.json` si se actualiza el `.docx`.

## Despliegue

### GitHub Pages
1. Subir el repositorio a GitHub.
2. Ir a **Settings → Pages → Build and deployment**.
3. Seleccionar **Deploy from a branch**, rama `main` y carpeta `/ (root)`.

### Vercel
1. Importar el repositorio en Vercel (Framework Preset: **Other**, sin comando de build).
