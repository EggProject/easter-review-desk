# A runner konténer image-e

A smoke harness a gép Docker démonját vezérli (a docker.sock-on át), és Playwrighttal egy Chrome for Testing
böngészőt indít. A runner image ezért három dolgot ad: a repo által rögzített Node- és pnpm-verziót, a Docker CLI-t,
és a Chrome rendszerkönyvtárait. A verziókat a repo `package.json` fájljának `engines.node` és `packageManager`
mezőjéből veszed.

```dockerfile
FROM docker:29.9.2-cli AS dockercli
FROM node:26.13.0-bookworm
COPY --from=dockercli /usr/local/bin/docker /usr/local/bin/docker
RUN apt-get update && apt-get install -y --no-install-recommends \
      libnss3 libnspr4 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libdbus-1-3 \
      libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 \
      libpango-1.0-0 libcairo2 libxshmfence1 libx11-xcb1 fonts-liberation unzip \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global --silent pnpm@12.17.0
```

- A Chrome for Testing verzióját a repo gyökerében a `.chrome-for-testing-version` fájl rögzíti. A binárisa a
  munkamappába kerül (például `chrome-for-testing/<verzió>/chrome-linux64/chrome`), és a futás a
  `PLAYWRIGHT_CHROMIUM_EXECUTABLE` változóval kapja meg az útvonalát.
- A `--network host` azért kell, mert a harness a `localhost` és a `127.0.0.1` portjain éri el az általa indított
  konténereket.
- A memórianyomást adó konténer ugyanebből az image-ből fut egy Python egysoros paranccsal, amely egy
  `bytearray`-t foglal le és alszik.
