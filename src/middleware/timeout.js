function timeoutMiddleware(req, res, next) {
  if (req.path.endsWith('/logs/stream')) return next();

  const timer = setTimeout(() => {
    if (!res.headersSent) {
      res.status(503).json({ message: 'Request timeout' });
    }
    req.destroy();
  }, 10000);

  res.on('finish', () => clearTimeout(timer));
  res.on('close', () => clearTimeout(timer));
  next();
}

module.exports = timeoutMiddleware;
