// Vercel function: serves the RSS feed from your own domain (avoids browser CORS blocks)
module.exports = async (req, res) => {
  try {
    const r = await fetch('https://rss.app/feeds/tUwZZuxr1xg0S6oF.xml');
    if (!r.ok) throw new Error(r.status);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=300');
    res.status(200).send(await r.text());
  } catch (e) {
    res.status(502).send('feed unavailable');
  }
};
