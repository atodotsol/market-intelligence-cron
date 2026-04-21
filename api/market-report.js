const fetch = require('node-fetch');
const nodemailer = require('nodemailer');

// Email configuration - using Gmail
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: 'your-email@gmail.com', // Replace with your email
    pass: process.env.EMAIL_PASSWORD // App-specific password from Gmail
  }
});

async function fetchCryptoData() {
  const response = await fetch(
    'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,solana,bonk&vs_currencies=usd&include_24hr_change=true'
  );
  const data = await response.json();
  
  return {
    btc: { price: data.bitcoin.usd, change: data.bitcoin.usd_24h_change },
    sol: { price: data.solana.usd, change: data.solana.usd_24h_change },
    bonk: { price: data.bonk.usd, change: data.bonk.usd_24h_change }
  };
}

async function fetchNewsData(newsApiKey) {
  const response = await fetch(
    `https://newsapi.org/v2/everything?q=(crypto OR bitcoin OR solana OR stocks OR market OR economy OR policy)&sortBy=publishedAt&language=en&pageSize=20&apiKey=${newsApiKey}`
  );
  const data = await response.json();
  return data.articles || [];
}

async function fetchStockData(alphaKey) {
  const response = await fetch(
    `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=^GSPC&apikey=${alphaKey}`
  );
  const data = await response.json();
  const quote = data['Global Quote'] || {};
  
  return {
    sp500: {
      price: parseFloat(quote['05. price']),
      change: parseFloat(quote['09. change'])
    }
  };
}

async function generateReportViaClaudeAPI(claudeKey, cryptoData, newsData, stockData) {
  const topNews = newsData.slice(0, 10).map(article => ({
    title: article.title,
    description: article.description,
    url: article.url,
    source: article.source.name,
    publishedAt: article.publishedAt
  }));
  
  const prompt = `You are a professional market analyst. Based on the following market data and news, generate a concise one-page market intelligence report for a crypto/stock trader in Prague (CET timezone).

MARKET DATA (last 24h):
- BTC: $${Math.round(cryptoData.btc.price)} (${cryptoData.btc.change.toFixed(2)}%)
- SOL: $${cryptoData.sol.price.toFixed(2)} (${cryptoData.sol.change.toFixed(2)}%)
- BONK: $${(cryptoData.bonk.price * 1000000).toFixed(2)}M (${cryptoData.bonk.change.toFixed(2)}%)
- S&P 500: ${Math.round(stockData.sp500.price)} (${stockData.sp500.change.toFixed(2)}%)

TOP NEWS (last 24h):
${topNews.map((n, i) => `${i+1}. "${n.title}" - ${n.source}\n   ${n.description}\n   Link: ${n.url}`).join('\n\n')}

REQUIREMENTS:
1. Create 2-3 key news headlines with direct market impact and likelihood percentages (ultra-reserved, educated estimates only)
2. Political impact analysis: For each major news item, explain how it benefits/harms LEFT-LEANING and RIGHT-LEANING policies globally. Be specific.
3. Key takeaway: One sentence maximum on overall market direction.
4. Format: Clean, professional, scannable. Short sentences only.
5. Likelihood percentages must be conservative (avoid >80% unless absolutely certain).

Return ONLY valid JSON in this exact structure:
{
  "headlines": [
    {
      "title": "headline",
      "impact": "bullish/bearish/neutral",
      "likelihood": 65,
      "why": "explanation",
      "url": "link"
    }
  ],
  "political": {
    "left": "Impact on left-leaning policies...",
    "right": "Impact on right-leaning policies..."
  },
  "takeaway": "One key insight."
}`;

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': claudeKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: 'claude-opus-4-1',
      max_tokens: 1000,
      messages: [{ role: 'user', content: prompt }]
    })
  });
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(`Claude API error: ${error.error?.message || 'Unknown error'}`);
  }
  
  const data = await response.json();
  const textContent = data.content[0]?.text || '';
  
  const jsonMatch = textContent.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('Invalid response format from Claude');
  
  return JSON.parse(jsonMatch[0]);
}

function formatReportAsHTML(report, cryptoData, stockData) {
  const btcChange = cryptoData.btc.change.toFixed(2);
  const solChange = cryptoData.sol.change.toFixed(2);
  const bonkChange = cryptoData.bonk.change.toFixed(2);
  const spChange = stockData.sp500.change.toFixed(2);
  
  const headlines = report.headlines.map(h => `
    <tr>
      <td style="padding: 12px; border-bottom: 1px solid #e0e0e0;">
        <strong>${h.title}</strong><br/>
        <small style="color: #666;">Impact: ${h.impact.toUpperCase()} | Likelihood: ${h.likelihood}%</small><br/>
        <small>${h.why}</small><br/>
        <a href="${h.url}" style="color: #0066cc; text-decoration: none;">Read more →</a>
      </td>
    </tr>
  `).join('');
  
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; color: #333; line-height: 1.6; }
        .container { max-width: 700px; margin: 0 auto; padding: 20px; background: #f9f9f9; }
        .header { background: #fff; padding: 20px; border-radius: 8px; border-left: 4px solid #0066cc; margin-bottom: 20px; }
        .header h1 { margin: 0; font-size: 24px; }
        .header p { margin: 5px 0 0; color: #666; font-size: 13px; }
        .prices { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 20px 0; }
        .price-card { background: #fff; padding: 12px; border-radius: 6px; text-align: center; border: 1px solid #e0e0e0; }
        .price-card .symbol { font-size: 12px; color: #666; font-weight: 500; }
        .price-card .value { font-size: 18px; font-weight: 600; margin: 8px 0; }
        .price-card .change { font-size: 12px; }
        .change-up { color: #10b981; }
        .change-down { color: #ef4444; }
        .section { background: #fff; padding: 20px; border-radius: 8px; margin-bottom: 20px; }
        .section h2 { margin: 0 0 15px; font-size: 16px; border-bottom: 1px solid #e0e0e0; padding-bottom: 10px; }
        table { width: 100%; border-collapse: collapse; }
        .political { display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 20px; }
        .political-box { padding: 15px; background: #f0f7ff; border-left: 4px solid #0066cc; border-radius: 6px; }
        .political-box h3 { margin: 0 0 10px; font-size: 13px; color: #0066cc; }
        .political-box p { margin: 0; font-size: 12px; color: #333; }
        .takeaway { background: #f0f7ff; padding: 15px; border-left: 4px solid #0066cc; border-radius: 6px; }
        .takeaway p { margin: 0; font-size: 13px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>📊 Market Intelligence Brief</h1>
          <p>Generated at ${new Date().toLocaleString('en-US', { timeZone: 'Europe/Prague' })} CET</p>
        </div>
        
        <div class="prices">
          <div class="price-card">
            <div class="symbol">BTC</div>
            <div class="value">$${Math.round(cryptoData.btc.price)}</div>
            <div class="change ${btcChange >= 0 ? 'change-up' : 'change-down'}">${btcChange >= 0 ? '+' : ''}${btcChange}%</div>
          </div>
          <div class="price-card">
            <div class="symbol">SOL</div>
            <div class="value">$${cryptoData.sol.price.toFixed(2)}</div>
            <div class="change ${solChange >= 0 ? 'change-up' : 'change-down'}">${solChange >= 0 ? '+' : ''}${solChange}%</div>
          </div>
          <div class="price-card">
            <div class="symbol">BONK</div>
            <div class="value">$${(cryptoData.bonk.price * 1000000).toFixed(2)}M</div>
            <div class="change ${bonkChange >= 0 ? 'change-up' : 'change-down'}">${bonkChange >= 0 ? '+' : ''}${bonkChange}%</div>
          </div>
          <div class="price-card">
            <div class="symbol">S&P 500</div>
            <div class="value">${Math.round(stockData.sp500.price)}</div>
            <div class="change ${spChange >= 0 ? 'change-up' : 'change-down'}">${spChange >= 0 ? '+' : ''}${spChange}%</div>
          </div>
        </div>
        
        <div class="section">
          <h2>Last 24h News & Market Impact</h2>
          <table>
            ${headlines}
          </table>
        </div>
        
        <div class="section">
          <h2>Political Impact Analysis</h2>
          <div class="political">
            <div class="political-box">
              <h3>Left-leaning policies</h3>
              <p>${report.political.left}</p>
            </div>
            <div class="political-box">
              <h3>Right-leaning policies</h3>
              <p>${report.political.right}</p>
            </div>
          </div>
        </div>
        
        <div class="takeaway">
          <strong style="font-size: 13px;">Key Takeaway</strong>
          <p>${report.takeaway}</p>
        </div>
      </div>
    </body>
    </html>
  `;
}

module.exports = async (req, res) => {
  // Verify it's a cron request from Vercel
  if (req.query.token !== process.env.CRON_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  
  try {
    // Fetch market data
    const cryptoData = await fetchCryptoData();
    const newsData = await fetchNewsData(process.env.NEWSAPI_KEY);
    const stockData = await fetchStockData(process.env.ALPHAVANTAGE_KEY);
    
    // Generate report via Claude
    const report = await generateReportViaClaudeAPI(
      process.env.CLAUDE_API_KEY,
      cryptoData,
      newsData,
      stockData
    );
    
    // Format as HTML email
    const htmlContent = formatReportAsHTML(report, cryptoData, stockData);
    
    // Send email
    await transporter.sendMail({
      from: 'your-email@gmail.com', // Replace with your email
      to: 'alejandrocano92@gmail.com',
      subject: '📊 Market Intelligence Brief - 6am Report',
      html: htmlContent
    });
    
    res.status(200).json({ success: true, message: 'Report generated and sent' });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ error: error.message });
  }
};
