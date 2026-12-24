// Vercel serverless function: /api/send
// Required Vercel environment variables:
// RESEND_API_KEY = secret API key from Resend
// RESEND_FROM_EMAIL = verified sender, e.g. PhotoCarb CBAM <forms@cbam.photocarb.com>

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Méthode non autorisée.' });
  }

  const { RESEND_API_KEY, RESEND_FROM_EMAIL } = process.env;
  if (!RESEND_API_KEY || !RESEND_FROM_EMAIL) {
    return res.status(500).json({ error: 'Configuration Resend incomplète : ajoutez RESEND_API_KEY et RESEND_FROM_EMAIL dans Vercel.' });
  }

  const { pdfBase64, company, responsible, position, replyTo } = req.body || {};
  if (typeof pdfBase64 !== 'string' || !pdfBase64 || pdfBase64.length > 18_000_000) {
    return res.status(400).json({ error: 'Le PDF est absent ou trop volumineux.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(replyTo || ''))) {
    return res.status(400).json({ error: 'Adresse e-mail de réponse invalide.' });
  }

  const safeCompany = String(company || 'Entreprise').replace(/[\\/:*?"<>|\r\n]+/g, '-').trim().slice(0, 90) || 'Entreprise';
  const safeName = String(responsible || '').slice(0, 160);
  const safePosition = String(position || '').slice(0, 160);
  const filename = `Formulaire_CBAM_${safeCompany.replace(/\s+/g, '_')}.pdf`;

  try {
    const resendResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: RESEND_FROM_EMAIL,
        to: ['contact@photocarb.com'],
        reply_to: replyTo,
        subject: `Transmission du formulaire CBAM – ${safeCompany}`,
        html: `
          <div style="font-family:Arial,sans-serif;background:#f3f6fa;padding:28px;color:#10243e">
            <div style="max-width:640px;margin:auto;background:#fff;border:1px solid #dce4ec;border-radius:16px;overflow:hidden">
              <div style="background:#10243e;padding:22px 28px;color:#fff"><div style="font-size:12px;letter-spacing:2px;color:#ffc629;font-weight:bold">PHOTOCARB</div><h1 style="font-size:22px;margin:8px 0 0">Transmission du formulaire CBAM</h1></div>
              <div style="padding:28px;line-height:1.65">
                <p>Bonjour l'équipe PhotoCarb,</p>
                <p>Nous vous transmettons notre formulaire de collecte des premières données CBAM, complété pour notre entreprise.</p>
                <h2 style="font-size:16px;border-bottom:2px solid #ffc629;padding-bottom:8px">Informations de l'entreprise</h2>
                <p><b>Entreprise :</b> ${escapeHtml(safeCompany)}<br><b>Responsable :</b> ${escapeHtml(safeName)}<br><b>Fonction :</b> ${escapeHtml(safePosition)}<br><b>E-mail :</b> ${escapeHtml(String(replyTo))}</p>
                <p>Vous trouverez en pièce jointe le formulaire complété au format PDF.</p>
                <p>Nous restons à votre disposition pour toute information complémentaire.</p>
                <p>Cordialement,<br>${escapeHtml(safeName)}</p>
              </div>
              <div style="background:#f6f8fb;padding:14px 28px;color:#64748b;font-size:11px">PhotoCarb · Formulaire CBAM</div>
            </div>
          </div>`,
        attachments: [{ filename, content: pdfBase64 }]
      })
    });

    const result = await resendResponse.json().catch(() => ({}));
    if (!resendResponse.ok) {
      console.error('Resend API error:', result);
      return res.status(resendResponse.status >= 400 && resendResponse.status < 500 ? 502 : 500)
        .json({ error: result.message || result.error || 'Resend a refusé l’envoi. Vérifiez le domaine expéditeur et la clé API.' });
    }
    return res.status(200).json({ success: true, id: result.id });
  } catch (error) {
    console.error('Email send error:', error);
    return res.status(500).json({ error: 'Erreur serveur pendant la communication avec Resend.' });
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
}
