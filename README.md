# LightPath

A proof of concept for choosing a walking route using OpenStreetMap data.

## Run locally

```sh
npm install
npm run dev
```

Open the local URL printed by Vite.

## GitHub Pages

The `main` branch is deployed to GitHub Pages by the workflow in
`.github/workflows/deploy-pages.yml`. In the repository settings, set
**Pages → Build and deployment → Source** to **GitHub Actions**. The site is
published at `https://lwswr.github.io/light-path/`.

## Live data sources

- Nominatim geocodes route text inputs into coordinates
- OSRM's public walking service returns route geometry, distance, and duration
- Overpass retrieves park polygons and street-lamp nodes around the routes
- Leaflet renders the live routes and OSM features over OpenStreetMap tiles

OSM alternatives are currently route alternatives, not yet safety-ranked by lighting or park proximity. The public demo services have usage limits and should be replaced with hosted or production APIs for a public app.
