const isVercel = Boolean(process.env.VERCEL)
const basePath = isVercel ? '' : '/sentinel'

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(isVercel ? {} : { output: 'export' }),
  basePath,
  assetPrefix: basePath,
  images: { unoptimized: true },
  trailingSlash: false,
  distDir: '.next',
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
}

module.exports = nextConfig
