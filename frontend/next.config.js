const isVercel = Boolean(process.env.VERCEL)
const basePath = isVercel ? '' : '/sentinel'

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(isVercel ? {} : { output: 'export' }),
  basePath,
  assetPrefix: basePath,
  images: { unoptimized: true },
  trailingSlash: false,
  // The dev-only "N" badge sits on top of the sidebar's user menu.
  devIndicators: false,
  distDir: '.next',
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
}

module.exports = nextConfig
