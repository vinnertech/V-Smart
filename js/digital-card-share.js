/**
 * VinnerTECH - Digital Visiting Card Sharing (Web Share API, WhatsApp, Files)
 */
window.SPT = window.SPT || {};

window.SPT.DigitalCardShare = (() => {
  'use strict';

  const { Utils, DigitalCardExport } = window.SPT;

  async function shareOrDownloadHtmlCard(card, categoryLabel, gradientCss, qrDataUrl) {
    const htmlStr = DigitalCardExport.buildStandaloneHtml(card, categoryLabel, gradientCss, qrDataUrl);
    const blob = new Blob([htmlStr], { type: 'text/html;charset=utf-8' });
    const file = new File([blob], 'my-digital-card.html', { type: 'text/html' });

    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: `${card.companyName || card.fullName || 'My'} Digital Visiting Card`,
          text: 'Open this interactive digital visiting card in any browser.',
          files: [file]
        });
        return;
      } catch (_) {}
    }

    Utils.downloadFile('my-digital-card.html', htmlStr, 'text/html;charset=utf-8');
    Utils.showToast('my-digital-card.html downloaded', 'success');
  }

  async function sharePngImage(card, categoryName = 'Business', qrDataUrl = '') {
    try {
      const blob = await DigitalCardExport.capturePngBlob(card, categoryName, qrDataUrl);
      const file = new File([blob], 'visiting-card.png', { type: 'image/png' });
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `${card.companyName || card.fullName || 'Digital'} Visiting Card`,
          files: [file]
        });
        return;
      }
      Utils.downloadFile('visiting-card.png', blob, 'image/png');
      Utils.showToast('visiting-card.png downloaded', 'success');
    } catch (err) {
      Utils.showToast(err.message || 'Could not share PNG image', 'warning');
    }
  }

  function shareViaWhatsApp(card, targetPhone = '') {
    const digits = String(targetPhone || '').replace(/\D/g, '');
    const msg = [
      `*${card.companyName || 'Digital Visiting Card'}*`,
      card.fullName ? `${card.fullName}${card.jobTitle ? ' — ' + card.jobTitle : ''}` : '',
      card.mobile ? `📞 ${card.mobile}` : '',
      card.email ? `✉️ ${card.email}` : '',
      card.website ? `🌐 ${card.website}` : '',
      card.officeAddress || card.businessAddress ? `📍 ${card.officeAddress || card.businessAddress}` : ''
    ].filter(Boolean).join('\n');

    const url = digits.length >= 7
      ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function shareNativeText(card) {
    const text = [
      card.companyName,
      card.fullName,
      card.jobTitle,
      card.mobile ? `Phone: ${card.mobile}` : '',
      card.email ? `Email: ${card.email}` : '',
      card.website ? `Web: ${card.website}` : '',
      card.officeAddress || card.businessAddress || ''
    ].filter(Boolean).join('\n');

    if (navigator.share) {
      try {
        await navigator.share({ title: card.companyName || card.fullName || 'Visiting Card', text });
        return;
      } catch (_) {}
    }
    Utils.copyToClipboard(text, 'Card details copied');
  }

  return {
    shareOrDownloadHtmlCard,
    sharePngImage,
    shareViaWhatsApp,
    shareNativeText
  };
})();
