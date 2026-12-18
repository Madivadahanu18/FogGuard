# Deploying FogGuard Frontend to AWS (S3 + CloudFront)

The frontend is a static React + Vite PWA compiled into `frontend/dist/`. It communicates with the FastAPI + Lambda backend via `VITE_API_BASE_URL` and is hosted on a **private S3 bucket** behind **CloudFront** using **Origin Access Control (OAC)** on the default `*.cloudfront.net` HTTPS domain.

---

## 1. Build Production Bundle

From `frontend/` (PowerShell):

```powershell
$env:VITE_API_BASE_URL="https://<your-api-id>.execute-api.<region>.amazonaws.com"
npm ci
npm run build
```

Verify:

- Output is in `frontend/dist/`.
- `VITE_USE_MOCKS` is **not** set (MSW is excluded from production builds).

---

## 2. S3 Bucket Setup (Private)

1. Create an S3 bucket (e.g. `fogguard-frontend-<account>-<region>`).
2. Keep **Block all public access = ON** (no S3 website hosting endpoint needed).
3. Attach a CloudFront OAC bucket policy allowing `s3:GetObject` only from your CloudFront distribution ARN (`AWS:SourceArn`).

---

## 3. CloudFront Distribution Configuration

- **Origin**: Your private S3 bucket regional endpoint (`*.s3.<region>.amazonaws.com`).
- **Origin Access**: Origin Access Control (OAC), signing requests (`SigV4`).
- **Viewer Protocol Policy**: `Redirect HTTP to HTTPS`.
- **Default Root Object**: `index.html`.
- **Domain**: Use the default `*.cloudfront.net` HTTPS domain (required for Service Worker, Geolocation, Speech, and Wake Lock APIs).

### Custom Error Responses (for Client-Side SPA Routes)

Configure these two custom error responses in CloudFront so direct navigation to `/drive`, `/nearby`, `/report`, `/sos`, `/share/:id`, `/admin`, or `/about` returns the SPA shell:

| HTTP Error Code | Customize Error Response | Response Page Path | HTTP Response Code |
| --------------- | ------------------------ | ------------------ | ------------------ |
| `403`           | Yes                      | `/index.html`      | `200`              |
| `404`           | Yes                      | `/index.html`      | `200`              |

---

## 4. Upload to S3 with Correct Cache-Control Headers

Upload hashed immutable assets (`assets/`, `icons/`) with long-lived caching, and upload entry/PWA control files (`index.html`, `sw.js`, `registerSW.js`, `manifest.webmanifest`, `workbox-*.js`) with `no-cache` so updates propagate immediately and trigger the `"Update available — reload"` toast:

```powershell
$BUCKET = "fogguard-frontend-<account>-<region>"

# 1. Hashed static assets (1 year immutable)
aws s3 sync frontend/dist s3://$BUCKET `
  --delete `
  --exclude "index.html" `
  --exclude "sw.js" `
  --exclude "registerSW.js" `
  --exclude "manifest.webmanifest" `
  --exclude "workbox-*.js" `
  --cache-control "public, max-age=31536000, immutable"

# 2. Entry HTML, Service Worker, and Web Manifest (always revalidate)
aws s3 cp frontend/dist/index.html s3://$BUCKET/index.html `
  --cache-control "no-cache, no-store, must-revalidate" `
  --content-type "text/html; charset=utf-8"

aws s3 cp frontend/dist/sw.js s3://$BUCKET/sw.js `
  --cache-control "no-cache, no-store, must-revalidate" `
  --content-type "application/javascript; charset=utf-8"

aws s3 cp frontend/dist/manifest.webmanifest s3://$BUCKET/manifest.webmanifest `
  --cache-control "no-cache, no-store, must-revalidate" `
  --content-type "application/manifest+json; charset=utf-8"

if (Test-Path frontend/dist/registerSW.js) {
  aws s3 cp frontend/dist/registerSW.js s3://$BUCKET/registerSW.js `
    --cache-control "no-cache, no-store, must-revalidate" `
    --content-type "application/javascript; charset=utf-8"
}
```

---

## 5. Invalidate CloudFront After Deploy

```powershell
aws cloudfront create-invalidation `
  --distribution-id <CLOUDFRONT_DISTRIBUTION_ID> `
  --paths "/index.html" "/sw.js" "/registerSW.js" "/manifest.webmanifest"
```

---

## 6. Backend CORS Checklist

Ensure FastAPI / API Gateway HTTP API allows:

- **Origins**: `https://<distribution>.cloudfront.net` (and `http://localhost:5173` for dev)
- **Methods**: `GET, POST, PUT, OPTIONS`
- **Headers**: `Content-Type, X-Admin-Key`
