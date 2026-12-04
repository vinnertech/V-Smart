/**
 * VinnerTECH - Digital Card Categories & Category-Specific Templates Engine
 * 24 Business Categories with multiple distinct templates & 4 color presets each.
 * Zero subscription/billing/premium restrictions: all templates are unlocked for all users.
 */
window.SPT = window.SPT || {};

window.SPT.DigitalCardTemplates = (() => {
  'use strict';

  const DEFAULT_CATEGORIES = [
    { id: 'it-software', name: 'IT & Software Companies', icon: 'bi-cpu', active: true },
    { id: 'digital-marketing', name: 'Digital Marketing Agencies', icon: 'bi-megaphone', active: true },
    { id: 'real-estate', name: 'Real Estate & Property Dealers', icon: 'bi-buildings', active: true },
    { id: 'doctors', name: 'Doctors & Healthcare Professionals', icon: 'bi-heart-pulse', active: true },
    { id: 'hospitals', name: 'Hospitals & Medical Clinics', icon: 'bi-hospital', active: true },
    { id: 'lawyers', name: 'Lawyers & Legal Consultants', icon: 'bi-bank', active: true },
    { id: 'education', name: 'Education & Coaching Institutes', icon: 'bi-mortarboard', active: true },
    { id: 'restaurants', name: 'Restaurants, Hotels & Cafes', icon: 'bi-cup-hot', active: true },
    { id: 'retail', name: 'Retail Shops & Supermarkets', icon: 'bi-shop', active: true },
    { id: 'beauty-salon', name: 'Beauty Parlours & Salons', icon: 'bi-stars', active: true },
    { id: 'freelancers', name: 'Freelancers & Consultants', icon: 'bi-laptop', active: true },
    { id: 'architects', name: 'Architects & Interior Designers', icon: 'bi-compass', active: true },
    { id: 'construction', name: 'Construction & Engineering', icon: 'bi-hammer', active: true },
    { id: 'automobile', name: 'Automobile Dealers & Services', icon: 'bi-car-front', active: true },
    { id: 'travel', name: 'Travel & Tourism Agencies', icon: 'bi-airplane', active: true },
    { id: 'finance', name: 'Financial Advisors & Insurance Agents', icon: 'bi-shield-check', active: true },
    { id: 'events', name: 'Event Management Companies', icon: 'bi-calendar2-heart', active: true },
    { id: 'photography', name: 'Photography & Videography', icon: 'bi-camera', active: true },
    { id: 'manufacturing', name: 'Manufacturing & Industrial Businesses', icon: 'bi-gear-wide-connected', active: true },
    { id: 'fashion', name: 'Fashion & Clothing Businesses', icon: 'bi-bag-heart', active: true },
    { id: 'electronics', name: 'Electronics & Mobile Shops', icon: 'bi-phone', active: true },
    { id: 'fitness', name: 'Fitness & Gym Professionals', icon: 'bi-activity', active: true },
    { id: 'personal-business', name: 'Personal Business & Entrepreneurs', icon: 'bi-briefcase', active: true },
    { id: 'other', name: 'Other Professional Services', icon: 'bi-grid', active: true }
  ];

  const PALETTE_GROUPS = {
    tech: [
      'linear-gradient(125deg, #0f172a 0%, #0f172a 58%, #0284c7 58.3%, #0ea5e9 74%, #1e293b 74.3%, #0f172a 100%)',
      'linear-gradient(135deg, #1e1b4b 0%, #4338ca 55%, #06b6d4 100%)',
      'linear-gradient(115deg, #090d16 0%, #111827 65%, #10b981 65.3%, #059669 100%)',
      'linear-gradient(135deg, #172554 0%, #1d4ed8 50%, #7c3aed 100%)'
    ],
    property: [
      'linear-gradient(112deg, #25233a 0%, #25233a 64%, #facc15 64.3%, #eab308 100%)',
      'linear-gradient(118deg, #111111 0%, #1c1917 68%, #ca8a04 68.3%, #facc15 80%, #171717 80.3%, #0a0a0a 100%)',
      'linear-gradient(135deg, #1e293b 0%, #334155 60%, #b45309 100%)',
      'linear-gradient(130deg, #064e3b 0%, #065f46 62%, #d97706 62.3%, #f59e0b 100%)'
    ],
    medical: [
      'linear-gradient(130deg, #0f172a 0%, #134e4a 58%, #14b8a6 58.3%, #0d9488 100%)',
      'linear-gradient(135deg, #0c4a6e 0%, #0284c7 60%, #38bdf8 100%)',
      'linear-gradient(120deg, #1e293b 0%, #0f766e 65%, #2dd4bf 100%)',
      'linear-gradient(135deg, #064e3b 0%, #059669 60%, #10b981 100%)'
    ],
    creative: [
      'linear-gradient(135deg, #2e1065 0%, #6d28d9 52%, #db2777 100%)',
      'linear-gradient(135deg, #881337 0%, #e11d48 55%, #f59e0b 100%)',
      'linear-gradient(125deg, #18181b 0%, #3b0764 58%, #ec4899 58.3%, #f43f5e 100%)',
      'linear-gradient(135deg, #312e81 0%, #7c3aed 55%, #0ea5e9 100%)'
    ],
    commerce: [
      'linear-gradient(155deg, #991b1b 0%, #dc2626 38%, #18181b 38.4%, #0f172a 100%)',
      'linear-gradient(120deg, #1e293b 0%, #334155 66%, #ea580c 66.3%, #f97316 100%)',
      'linear-gradient(135deg, #7c2d12 0%, #ea580c 55%, #f59e0b 100%)',
      'linear-gradient(135deg, #450a0a 0%, #b91c1c 60%, #ef4444 100%)'
    ],
    formal: [
      'linear-gradient(118deg, #111111 0%, #1c1917 70%, #ca8a04 70.3%, #facc15 80%, #171717 80.3%, #0a0a0a 100%)',
      'linear-gradient(135deg, #0b1120 0%, #1e293b 65%, #475569 100%)',
      'linear-gradient(135deg, #1e1b4b 0%, #312e81 65%, #6366f1 100%)',
      'linear-gradient(125deg, #171717 0%, #262626 62%, #d4af37 62.3%, #a16207 100%)'
    ]
  };

  const CATEGORY_PALETTE_MAP = {
    'it-software': 'tech',
    'digital-marketing': 'creative',
    'real-estate': 'property',
    'doctors': 'medical',
    'hospitals': 'medical',
    'lawyers': 'formal',
    'education': 'tech',
    'restaurants': 'commerce',
    'retail': 'commerce',
    'beauty-salon': 'creative',
    'freelancers': 'tech',
    'architects': 'property',
    'construction': 'property',
    'automobile': 'commerce',
    'travel': 'medical',
    'finance': 'formal',
    'events': 'creative',
    'photography': 'creative',
    'manufacturing': 'commerce',
    'fashion': 'creative',
    'electronics': 'tech',
    'fitness': 'commerce',
    'personal-business': 'formal',
    'other': 'tech'
  };

  function generateDefaultTemplates() {
    const templates = [];
    for (const cat of DEFAULT_CATEGORIES) {
      const group = CATEGORY_PALETTE_MAP[cat.id] || 'tech';
      const presets = PALETTE_GROUPS[group];
      const shortName = cat.name.split('&')[0].trim();

      templates.push(
        {
          id: `tpl_${cat.id}_geo`,
          categoryId: cat.id,
          name: `${shortName} Geometric`,
          description: `Modern diagonal geometric layout tailored for ${cat.name}.`,
          layout: 'geometric',
          presets,
          defaultGradient: presets[0],
          buttonStyle: 'pill',
          iconStyle: 'circle',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          active: true,
          isDefault: true
        },
        {
          id: `tpl_${cat.id}_corp`,
          categoryId: cat.id,
          name: `${shortName} Corporate`,
          description: `Left-aligned executive card for ${cat.name}.`,
          layout: 'left-corporate',
          presets,
          defaultGradient: presets[1],
          buttonStyle: 'rounded',
          iconStyle: 'square',
          fontFamily: '"Segoe UI", Roboto, sans-serif',
          active: true,
          isDefault: false
        },
        {
          id: `tpl_${cat.id}_center`,
          categoryId: cat.id,
          name: `${shortName} Centered`,
          description: `Centered logo & profile spotlight for ${cat.name}.`,
          layout: 'centered',
          presets,
          defaultGradient: presets[2],
          buttonStyle: 'pill',
          iconStyle: 'circle',
          fontFamily: 'Georgia, serif',
          active: true,
          isDefault: false
        },
        {
          id: `tpl_${cat.id}_minimal`,
          categoryId: cat.id,
          name: `${shortName} Minimal`,
          description: `Clean, crisp minimal gradient layout for ${cat.name}.`,
          layout: 'minimal',
          presets,
          defaultGradient: presets[3],
          buttonStyle: 'square',
          iconStyle: 'outline',
          fontFamily: 'Inter, system-ui, sans-serif',
          active: true,
          isDefault: false
        }
      );
    }
    return templates;
  }

  return {
    DEFAULT_CATEGORIES,
    PALETTE_GROUPS,
    generateDefaultTemplates
  };
})();
