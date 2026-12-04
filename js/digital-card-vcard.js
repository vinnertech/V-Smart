/**
 * VinnerTECH - Digital Visiting Card vCard (.vcf) Generator
 */
window.SPT = window.SPT || {};

window.SPT.DigitalCardVCard = (() => {
  'use strict';

  const { Utils } = window.SPT;

  function escapeVcf(val) {
    return String(val || '')
      .replace(/\\/g, '\\\\')
      .replace(/\r?\n/g, '\\n')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .trim();
  }

  function buildVCard(card) {
    const parts = (card.fullName || '').trim().split(/\s+/);
    const first = parts[0] || '';
    const last = parts.length > 1 ? parts.slice(1).join(' ') : '';
    const lines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `N:${escapeVcf(last)};${escapeVcf(first)};;;`,
      `FN:${escapeVcf(card.fullName || card.companyName || 'Contact')}`
    ];
    if (card.companyName) lines.push(`ORG:${escapeVcf(card.companyName)}`);
    if (card.jobTitle) lines.push(`TITLE:${escapeVcf(card.jobTitle)}`);
    if (card.mobile) lines.push(`TEL;TYPE=CELL:${card.mobile.trim()}`);
    if (card.whatsapp && card.whatsapp !== card.mobile) lines.push(`TEL;TYPE=WORK:${card.whatsapp.trim()}`);
    if (card.altPhone) lines.push(`TEL;TYPE=VOICE:${card.altPhone.trim()}`);
    if (card.email && Utils.isValidEmail(card.email)) lines.push(`EMAIL:${card.email.trim()}`);
    const site = Utils.normalizeUrl(card.website);
    if (site) lines.push(`URL:${site}`);
    const addr = card.officeAddress || card.businessAddress || '';
    if (addr.trim()) lines.push(`ADR:;;${escapeVcf(addr)};;;;`);
    if (card.shortBio) lines.push(`NOTE:${escapeVcf(card.shortBio)}`);
    lines.push('END:VCARD');
    return lines.join('\r\n');
  }

  function downloadVCard(card) {
    const vcf = buildVCard(card);
    Utils.downloadFile('my-contact.vcf', vcf, 'text/vcard;charset=utf-8');
    Utils.showToast('my-contact.vcf downloaded', 'success');
  }

  return {
    buildVCard,
    downloadVCard
  };
})();
