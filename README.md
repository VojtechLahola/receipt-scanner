# Receipt Scanner

[![CI](https://github.com/VojtechLahola/receipt-scanner/actions/workflows/ci.yml/badge.svg)](https://github.com/VojtechLahola/receipt-scanner/actions/workflows/ci.yml)

Take a photo of a receipt. The app reads the shop, date, items and total, lets you correct them, and shows where your money goes.

![Checking a scanned receipt](docs/review.png)
![Monthly overview](docs/overview.png)

*The receipts shown are generated samples from invented shops.*

## Features

- Reads Czech and English receipts with Tesseract OCR, on your own server
- Understands quantities, weighed goods, discounts, VAT tables and cash rounding
- Checks that the items add up to the total and warns when they don't
- Sorts items into categories and shows monthly spending
- Accounts, where each user sees only their own receipts

## Run it

With Docker:

```sh
docker compose up --build
```

Open http://localhost:3000 and try the images in [`samples/`](samples).

For development you need Node 22, PostgreSQL and [Tesseract](https://tesseract-ocr.github.io/tessdoc/Installation.html) with the `ces` and `eng` languages:

```sh
cp .env.example .env
docker compose up -d db
npm install
npm run dev          # web app on http://localhost:5173
```

## Tests

```sh
docker compose exec db createdb -U postgres receipt_scanner_test   # once
npm test
```

The API tests use a real PostgreSQL database, which they empty. Set `TEST_DATABASE_URL` to use a different one.

## How it works

```
photo -> clean up (sharp) -> text (Tesseract) -> parse -> categorise -> you review -> saved
```

```
web/      React + Vite, hand-written CSS and charts
server/   Fastify API, scanning and statistics
shared/   API types used by both
```

A few decisions worth explaining:

- **OCR makes mistakes, so nothing counts until you confirm it.** If the total can't be found, it stays empty instead of being guessed.
- **Amounts are integers** in minor units (haléře, cents), because floating point can't store 0.1 exactly.
- **The parser is a pure function** from text to data, so it can be tested without images.
- **Uploads are untrusted.** The type is detected from the content, and images are re-encoded, which also removes GPS data.
- **Passwords** are hashed with scrypt, and the database stores only a hash of each session token.

## Limits

- Tested on generated receipts only, not yet on a set of real photos.
- Crumpled paper, strong perspective and heavy blur are not corrected.
- Similar characters get mixed up: "1l" can be read as "11".
- Categories come from keyword rules.
- Rate limits are kept in memory, so they apply per server.

## Licence

[MIT](LICENSE)
