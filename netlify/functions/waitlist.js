// Netlify Function: /.netlify/functions/waitlist
// Handles waitlist signups server-side so the Brevo API key never appears
// in page source. Reads the key from an environment variable set in
// Netlify's dashboard (Site settings → Environment variables), not from code.

exports.handler = async (event) => {
  // Only allow POST requests
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  const BREVO_API_KEY = process.env.BREVO_API_KEY;
  if (!BREVO_API_KEY) {
    return { statusCode: 500, body: JSON.stringify({ error: 'Server not configured' }) };
  }

  let payload;
  try {
    payload = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: 'Invalid request body' }) };
  }

  const { email, source } = payload;
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email || !emailPattern.test(email)) {
    return { statusCode: 400, body: JSON.stringify({ error: 'A valid email is required' }) };
  }

  const pageSource = source === 'professional' ? 'Trustiqa Professional Page' : 'Trustiqa Private Page';
  const subject = source === 'professional' ? "You're on the Trustiqa Business waitlist" : "You're on the Trustiqa waitlist";
  const heading = source === 'professional' ? 'You are on the business waitlist.' : 'You are on the list.';
  const body = source === 'professional'
    ? 'Thank you for joining the Trustiqa Professional waitlist. We are building a verification platform designed to help businesses sort real from fake, protect their teams, and recover the opportunities that get lost in the noise.'
    : 'Thank you for joining the Trustiqa waitlist. We are building a verification platform designed to help you know whether a digital interaction is safe, in plain language, in your language.';

  try {
    // Add contact to Brevo list
    const contactRes = await fetch('https://api.brevo.com/v3/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-key': BREVO_API_KEY },
      body: JSON.stringify({
        email,
        listIds: [3],
        updateEnabled: true,
        attributes: { SOURCE: pageSource }
      })
    });

    // Brevo returns 204 for new contact, 400 "duplicate_parameter" if already on the list — both are fine
    if (!contactRes.ok && contactRes.status !== 400) {
      const errText = await contactRes.text();
      console.error('Brevo contact error:', errText);
      return { statusCode: 502, body: JSON.stringify({ error: 'Could not save your email. Please try again.' }) };
    }

    // Send confirmation email
    const emailRes = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-key': BREVO_API_KEY },
      body: JSON.stringify({
        sender: { name: 'Trustiqa', email: 'trustfenceai@gmail.com' },
        to: [{ email }],
        subject,
        htmlContent: `<div style="font-family:Inter,sans-serif;background:#f0faf5;color:#1a2332;padding:40px;max-width:560px;margin:0 auto;border-radius:12px;"><span style="font-size:1.4rem;font-weight:800;color:#0d1b2a;">🛡 Trust<span style="color:#00c47a">iqa</span></span><h1 style="font-size:1.5rem;font-weight:800;margin:20px 0 16px;color:#0d1b2a;">${heading}</h1><p style="color:#6b7a8d;margin-bottom:24px;line-height:1.7;">${body}</p><p style="color:#6b7a8d;font-size:0.85rem;">Fritz Ekane, Founder and CEO, Trustiqa<br><a href="https://trustiqa.com" style="color:#00c47a;">trustiqa.com</a></p></div>`
      })
    });

    if (!emailRes.ok) {
      const errText = await emailRes.text();
      console.error('Brevo email send error:', errText);
      // Contact was still saved successfully, so don't fail the whole request —
      // but log this clearly so it shows up in Netlify function logs.
    }

    return { statusCode: 200, body: JSON.stringify({ success: true, emailSent: emailRes.ok }) };
  } catch (err) {
    console.error('Waitlist function error:', err);
    return { statusCode: 500, body: JSON.stringify({ error: 'Something went wrong. Please try again.' }) };
  }
};
