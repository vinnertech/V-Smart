/**
 * V-SmartApp by VinnerTECH - Website Builder Component, Theme & Template Library
 * Offline-first structured data models, theme presets, categorized sections, and multi-page templates.
 */
window.SPT = window.SPT || {};

window.SPT.WbLibrary = (() => {
  'use strict';

  const uid = (p = 'sec') => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  const CATEGORIES = [
    'Business Website',
    'Corporate Website',
    'Portfolio Website',
    'Freelancer Website',
    'Agency Website',
    'Restaurant Website',
    'Hotel Website',
    'Educational Website',
    'Coaching Website',
    'E-commerce Landing Page',
    'Medical/Healthcare Website',
    'Real Estate Website',
    'Photography Website',
    'Event Website',
    'Personal Website',
    'Product Landing Page',
    'SaaS Website',
    'Digital Agency Website',
    'Local Shop Website',
    'Construction Website'
  ];

  const FONT_OPTIONS = [
    { id: 'system', label: 'System UI (Offline)', value: 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif' },
    { id: 'georgia', label: 'Georgia Serif (Offline)', value: 'Georgia, "Times New Roman", serif' },
    { id: 'mono', label: 'Monospace (Offline)', value: '"Cascadia Code", "Fira Code", Consolas, monospace' },
    { id: 'inter', label: 'Inter (Google Font / Fallback)', value: '"Inter", system-ui, sans-serif', google: 'Inter:wght@400;600;700;800' },
    { id: 'poppins', label: 'Poppins (Google Font / Fallback)', value: '"Poppins", system-ui, sans-serif', google: 'Poppins:wght@400;600;700' },
    { id: 'playfair', label: 'Playfair Display (Google Font / Fallback)', value: '"Playfair Display", Georgia, serif', google: 'Playfair+Display:wght@600;700' }
  ];

  const THEME_PRESETS = [
    {
      id: 'corporate-blue',
      name: 'Corporate Blue',
      primary: '#2563eb',
      secondary: '#0f172a',
      accent: '#0ea5e9',
      bg: '#ffffff',
      surface: '#f8fafc',
      text: '#1e293b',
      muted: '#64748b',
      headingFont: 'system',
      bodyFont: 'system',
      buttonStyle: 'rounded'
    },
    {
      id: 'modern-minimal',
      name: 'Modern Minimal',
      primary: '#18181b',
      secondary: '#3f3f46',
      accent: '#6366f1',
      bg: '#ffffff',
      surface: '#f4f4f5',
      text: '#18181b',
      muted: '#71717a',
      headingFont: 'system',
      bodyFont: 'system',
      buttonStyle: 'square'
    },
    {
      id: 'professional-dark',
      name: 'Professional Dark',
      primary: '#38bdf8',
      secondary: '#1e293b',
      accent: '#818cf8',
      bg: '#0b1120',
      surface: '#111827',
      text: '#f1f5f9',
      muted: '#94a3b8',
      headingFont: 'system',
      bodyFont: 'system',
      buttonStyle: 'rounded'
    },
    {
      id: 'creative-purple',
      name: 'Creative Purple',
      primary: '#7c3aed',
      secondary: '#312e81',
      accent: '#ec4899',
      bg: '#ffffff',
      surface: '#faf5ff',
      text: '#1f2937',
      muted: '#6b7280',
      headingFont: 'poppins',
      bodyFont: 'inter',
      buttonStyle: 'pill'
    },
    {
      id: 'nature-green',
      name: 'Nature Green',
      primary: '#059669',
      secondary: '#064e3b',
      accent: '#f59e0b',
      bg: '#ffffff',
      surface: '#ecfdf5',
      text: '#1f2937',
      muted: '#4b5563',
      headingFont: 'system',
      bodyFont: 'system',
      buttonStyle: 'rounded'
    },
    {
      id: 'elegant-bw',
      name: 'Elegant Black & White',
      primary: '#111111',
      secondary: '#444444',
      accent: '#d97706',
      bg: '#ffffff',
      surface: '#fafafa',
      text: '#111111',
      muted: '#666666',
      headingFont: 'georgia',
      bodyFont: 'system',
      buttonStyle: 'outlined'
    },
    {
      id: 'warm-business',
      name: 'Warm Business',
      primary: '#ea580c',
      secondary: '#431407',
      accent: '#f59e0b',
      bg: '#fffbeb',
      surface: '#fef3c7',
      text: '#292524',
      muted: '#78716c',
      headingFont: 'system',
      bodyFont: 'system',
      buttonStyle: 'rounded'
    },
    {
      id: 'tech-gradient',
      name: 'Technology Gradient',
      primary: '#4f46e5',
      secondary: '#0284c7',
      accent: '#06b6d4',
      bg: '#f8fafc',
      surface: '#ffffff',
      text: '#0f172a',
      muted: '#475569',
      headingFont: 'inter',
      bodyFont: 'inter',
      buttonStyle: 'pill'
    }
  ];

  // Offline-safe SVG artwork generator for starter placeholders
  function makeSvgArt(title, bg1 = '#4f46e5', bg2 = '#0ea5e9', w = 800, h = 500) {
    const safeTitle = String(title || 'Visual').replace(/[<>&"]/g, '');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${w * 0.82}" cy="${h * 0.24}" r="${Math.min(w, h) * 0.22}" fill="rgba(255,255,255,0.14)"/><circle cx="${w * 0.18}" cy="${h * 0.8}" r="${Math.min(w, h) * 0.16}" fill="rgba(255,255,255,0.1)"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="system-ui,sans-serif" font-size="${Math.round(h * 0.08)}" font-weight="700">${safeTitle}</text></svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  const DEFAULT_RESPONSIVE = {
    hideDesktop: false,
    hideTablet: false,
    hideMobile: false,
    columnsDesktop: 3,
    columnsTablet: 2,
    columnsMobile: 1,
    paddingY: 64
  };

  const DEFAULT_STYLES = {
    bgType: 'surface', // 'bg' | 'surface' | 'solid' | 'gradient' | 'image'
    bgColor: '',
    bgGradient: 'linear-gradient(135deg, var(--wb-primary), var(--wb-accent))',
    bgImage: '',
    overlayColor: '#0f172a',
    overlayOpacity: 0.45,
    textColor: '',
    align: 'left',
    maxWidth: '1140px',
    paddingTop: 64,
    paddingBottom: 64,
    marginTop: 0,
    marginBottom: 0,
    borderRadius: 0,
    borderWidth: 0,
    borderColor: '#e2e8f0',
    shadow: 'none',
    fontSize: 16
  };

  const COMPONENT_DEFINITIONS = [
    // HERO SECTIONS
    {
      type: 'hero-split',
      category: 'Hero',
      name: 'Split Hero with Image',
      icon: 'bi-layout-split',
      description: 'Headline, subtitle, dual CTAs, and side visual.',
      defaultContent: {
        badge: 'Trusted by Growing Teams',
        heading: 'Build Your Digital Presence Effortlessly',
        subheading: 'Launch modern, fast, responsive websites tailored for your customers and business growth.',
        primaryBtnText: 'Get Started',
        primaryBtnUrl: 'contact.html',
        secondaryBtnText: 'Explore Services',
        secondaryBtnUrl: 'services.html',
        imageUrl: makeSvgArt('Modern Business Hero', '#4f46e5', '#0ea5e9'),
        imageAlt: 'Hero showcase illustration',
        imageFit: 'cover',
        imageRadius: 16
      },
      defaultStyles: { bgType: 'bg', paddingTop: 72, paddingBottom: 72 }
    },
    {
      type: 'hero-full',
      category: 'Hero',
      name: 'Full-Width Gradient Hero',
      icon: 'bi-aspect-ratio',
      description: 'Centered bold banner with gradient or image backdrop.',
      defaultContent: {
        badge: 'Welcome',
        heading: 'Smart Solutions for Modern Businesses',
        subheading: 'Delivering quality, reliability, and measurable results with every project.',
        primaryBtnText: 'Contact Us Today',
        primaryBtnUrl: 'contact.html',
        secondaryBtnText: 'Learn More',
        secondaryBtnUrl: 'about.html'
      },
      defaultStyles: { bgType: 'gradient', bgGradient: 'linear-gradient(135deg, var(--wb-primary), var(--wb-secondary))', textColor: '#ffffff', align: 'center', paddingTop: 96, paddingBottom: 96 }
    },
    // CONTENT SECTIONS
    {
      type: 'about-split',
      category: 'Content',
      name: 'About Us Section',
      icon: 'bi-info-square',
      description: 'Story section with image, mission highlights, and CTA.',
      defaultContent: {
        eyebrow: 'About Us',
        heading: 'Driven by Craftsmanship & Customer Trust',
        paragraph: 'We partner with businesses to create reliable solutions that stand the test of time. Our dedicated team blends industry expertise with modern execution.',
        bullets: ['10+ Years Industry Experience', 'Dedicated Support & Transparent Pricing', 'Quality-First Delivery'],
        btnText: 'Our Story',
        btnUrl: 'about.html',
        imageUrl: makeSvgArt('About Our Team', '#059669', '#0ea5e9'),
        imageAlt: 'Team overview image',
        imageRadius: 14
      },
      defaultStyles: { bgType: 'surface', paddingTop: 64, paddingBottom: 64 }
    },
    {
      type: 'features-grid',
      category: 'Content',
      name: 'Features Grid',
      icon: 'bi-grid-3x2-gap',
      description: 'Responsive multi-column feature cards with icons.',
      defaultContent: {
        eyebrow: 'Why Choose Us',
        heading: 'Built for Speed, Reliability & Growth',
        subheading: 'Everything you need to serve your clients professionally.',
        items: [
          { icon: 'bi-lightning-charge-fill', title: 'Fast Turnaround', text: 'Quick execution with clear milestones and proactive updates.' },
          { icon: 'bi-shield-check', title: 'Trusted Quality', text: 'Thoroughly verified deliverables built to high standards.' },
          { icon: 'bi-headset', title: 'Responsive Support', text: 'Direct communication via phone, WhatsApp, and email.' }
        ]
      },
      defaultStyles: { bgType: 'bg', align: 'center', paddingTop: 64, paddingBottom: 64 }
    },
    {
      type: 'services-grid',
      category: 'Content',
      name: 'Services Cards',
      icon: 'bi-briefcase',
      description: 'Showcase your core services with descriptions and links.',
      defaultContent: {
        eyebrow: 'What We Offer',
        heading: 'Our Core Services',
        subheading: 'Tailored packages designed around your business goals.',
        items: [
          { title: 'Strategy & Consulting', price: 'Custom', text: 'Actionable roadmaps to streamline operations and scale sustainably.', btnText: 'Inquire', btnUrl: 'contact.html' },
          { title: 'Design & Implementation', price: 'Popular', text: 'End-to-end execution focused on usability and polish.', btnText: 'Inquire', btnUrl: 'contact.html' },
          { title: 'Ongoing Maintenance', price: 'Monthly', text: 'Proactive monitoring, updates, and priority assistance.', btnText: 'Inquire', btnUrl: 'contact.html' }
        ]
      },
      defaultStyles: { bgType: 'surface', align: 'center', paddingTop: 64, paddingBottom: 64 }
    },
    {
      type: 'pricing-plans',
      category: 'Content',
      name: 'Pricing Plans',
      icon: 'bi-tags',
      description: '3-tier pricing table with highlighted recommended plan.',
      defaultContent: {
        eyebrow: 'Transparent Pricing',
        heading: 'Choose a Plan That Fits Your Needs',
        plans: [
          { name: 'Starter', price: '$199', period: '/project', featured: false, features: ['Up to 3 Pages', 'Responsive Mobile Layout', 'Basic SEO Setup'], btnText: 'Choose Starter', btnUrl: 'contact.html' },
          { name: 'Professional', price: '$499', period: '/project', featured: true, features: ['Up to 8 Pages', 'Custom Brand Styling', 'WhatsApp & Email Form', 'Priority Support'], btnText: 'Most Popular', btnUrl: 'contact.html' },
          { name: 'Enterprise', price: '$999', period: '/project', featured: false, features: ['Unlimited Pages', 'Full Asset Package', 'Dedicated Consultation'], btnText: 'Contact Sales', btnUrl: 'contact.html' }
        ]
      },
      defaultStyles: { bgType: 'bg', align: 'center', paddingTop: 64, paddingBottom: 64 }
    },
    {
      type: 'stats-counter',
      category: 'Content',
      name: 'Statistics Counter',
      icon: 'bi-bar-chart-line',
      description: 'Highlight key numbers, clients served, and milestones.',
      defaultContent: {
        items: [
          { value: '500+', label: 'Happy Clients' },
          { value: '1,200+', label: 'Projects Completed' },
          { value: '99%', label: 'Client Satisfaction' },
          { value: '24/7', label: 'Support Availability' }
        ]
      },
      defaultStyles: { bgType: 'solid', bgColor: '#0f172a', textColor: '#ffffff', align: 'center', paddingTop: 48, paddingBottom: 48 }
    },
    {
      type: 'team-members',
      category: 'Content',
      name: 'Team Members',
      icon: 'bi-people',
      description: 'Introduce leadership or team specialists.',
      defaultContent: {
        eyebrow: 'Our People',
        heading: 'Meet the Experts',
        items: [
          { name: 'Aarav Mehta', role: 'Founder & Lead Architect', bio: '12+ years leading digital transformation.', avatar: makeSvgArt('AM', '#2563eb', '#0ea5e9', 300, 300) },
          { name: 'Priya Sharma', role: 'Design Director', bio: 'Focused on accessible, human-centered UI.', avatar: makeSvgArt('PS', '#7c3aed', '#ec4899', 300, 300) },
          { name: 'Rohan Kulkarni', role: 'Operations Head', bio: 'Ensuring timely delivery on every project.', avatar: makeSvgArt('RK', '#059669', '#10b981', 300, 300) }
        ]
      },
      defaultStyles: { bgType: 'surface', align: 'center', paddingTop: 64, paddingBottom: 64 }
    },
    {
      type: 'testimonials',
      category: 'Content',
      name: 'Testimonials',
      icon: 'bi-chat-quote',
      description: 'Customer reviews and social proof cards.',
      defaultContent: {
        eyebrow: 'Client Feedback',
        heading: 'What Our Clients Say',
        items: [
          { quote: 'Professional execution from day one. Our inquiries doubled within weeks of launching.', author: 'Neha Verma', role: 'Director, Apex Retail' },
          { quote: 'Clean design, mobile friendly, and delivered right on schedule without hassle.', author: 'Vikram Joshi', role: 'Owner, GreenLeaf Cafe' },
          { quote: 'Transparent communication and attention to detail we rarely see elsewhere.', author: 'Sonia Patel', role: 'Consultant' }
        ]
      },
      defaultStyles: { bgType: 'bg', align: 'center', paddingTop: 64, paddingBottom: 64 }
    },
    {
      type: 'faq-accordion',
      category: 'Content',
      name: 'FAQ Accordion',
      icon: 'bi-question-circle',
      description: 'Interactive expand/collapse questions and answers.',
      defaultContent: {
        eyebrow: 'FAQ',
        heading: 'Frequently Asked Questions',
        items: [
          { q: 'How long does it take to get started?', a: 'Most projects kick off within 24–48 hours after confirming requirements.' },
          { q: 'Are your websites mobile-friendly?', a: 'Yes, every layout is mobile-first and tested across phones, tablets, and desktops.' },
          { q: 'Can we update content later?', a: 'Yes, clean structured code and modular sections make future edits simple.' }
        ]
      },
      defaultStyles: { bgType: 'surface', paddingTop: 64, paddingBottom: 64 }
    },
    {
      type: 'image-gallery',
      category: 'Content',
      name: 'Image Gallery',
      icon: 'bi-images',
      description: 'Responsive photo/portfolio grid with captions.',
      defaultContent: {
        eyebrow: 'Portfolio',
        heading: 'Recent Work & Highlights',
        items: [
          { imageUrl: makeSvgArt('Project Showcase 1', '#2563eb', '#38bdf8', 600, 420), caption: 'Brand Identity & Web', alt: 'Showcase 1' },
          { imageUrl: makeSvgArt('Project Showcase 2', '#7c3aed', '#ec4899', 600, 420), caption: 'Mobile Commerce Flow', alt: 'Showcase 2' },
          { imageUrl: makeSvgArt('Project Showcase 3', '#059669', '#14b8a6', 600, 420), caption: 'Corporate Portal', alt: 'Showcase 3' }
        ]
      },
      defaultStyles: { bgType: 'bg', align: 'center', paddingTop: 64, paddingBottom: 64 }
    },
    {
      type: 'timeline-steps',
      category: 'Content',
      name: 'Process / Timeline Steps',
      icon: 'bi-list-ol',
      description: 'Numbered step-by-step workflow or company timeline.',
      defaultContent: {
        eyebrow: 'How It Works',
        heading: 'Simple 3-Step Process',
        items: [
          { step: '01', title: 'Discovery Call', text: 'Understand your goals, audience, and target timeline.' },
          { step: '02', title: 'Design & Build', text: 'Craft clean, responsive pages aligned with your brand.' },
          { step: '03', title: 'Launch & Support', text: 'Go live smoothly with ongoing guidance.' }
        ]
      },
      defaultStyles: { bgType: 'surface', align: 'center', paddingTop: 64, paddingBottom: 64 }
    },
    {
      type: 'cta-banner',
      category: 'Content',
      name: 'Call-to-Action Banner',
      icon: 'bi-megaphone',
      description: 'High-contrast conversion banner with action button.',
      defaultContent: {
        heading: 'Ready to Start Your Project?',
        subheading: 'Reach out today for a free consultation and custom quote.',
        btnText: 'Schedule a Call',
        btnUrl: 'contact.html'
      },
      defaultStyles: { bgType: 'gradient', bgGradient: 'linear-gradient(135deg, var(--wb-primary), var(--wb-accent))', textColor: '#ffffff', align: 'center', paddingTop: 56, paddingBottom: 56 }
    },
    // FORMS & CONTACT
    {
      type: 'contact-form',
      category: 'Forms',
      name: 'Contact & Inquiry Form',
      icon: 'bi-envelope-paper',
      description: 'Static-safe form with WhatsApp, Mailto, or external endpoint.',
      defaultContent: {
        eyebrow: 'Get in Touch',
        heading: 'Send Us a Message',
        subheading: 'Fill in your details below to open a WhatsApp inquiry or email draft.',
        mode: 'whatsapp', // 'whatsapp' | 'mailto' | 'endpoint'
        whatsappNumber: '919876543210',
        emailTo: 'hello@example.com',
        endpointUrl: '',
        submitText: 'Send Inquiry',
        successMessage: 'Thank you! Your inquiry draft has been prepared.',
        address: '101 Business Plaza, Main Road, City',
        phone: '+91 98765 43210',
        email: 'hello@example.com',
        hours: 'Mon–Sat: 9:30 AM – 7:00 PM',
        fields: [
          { id: 'f_name', type: 'text', label: 'Full Name', placeholder: 'Enter your name', required: true },
          { id: 'f_email', type: 'email', label: 'Email Address', placeholder: 'you@example.com', required: true },
          { id: 'f_phone', type: 'tel', label: 'Phone / WhatsApp', placeholder: '+91...', required: false },
          { id: 'f_topic', type: 'select', label: 'Inquiry Type', options: 'General Inquiry,Request Quote,Support', required: false },
          { id: 'f_msg', type: 'textarea', label: 'Message', placeholder: 'Tell us how we can help...', required: true }
        ]
      },
      defaultStyles: { bgType: 'bg', paddingTop: 64, paddingBottom: 64 }
    },
    {
      type: 'newsletter-box',
      category: 'Forms',
      name: 'Newsletter Signup',
      icon: 'bi-mailbox',
      description: 'Email subscription block with configurable mailto/endpoint.',
      defaultContent: {
        heading: 'Stay Updated With Our Latest News',
        subheading: 'Subscribe for updates, offers, and helpful guides.',
        placeholder: 'Enter your email address',
        btnText: 'Subscribe',
        mode: 'mailto',
        emailTo: 'newsletter@example.com',
        endpointUrl: ''
      },
      defaultStyles: { bgType: 'surface', align: 'center', paddingTop: 48, paddingBottom: 48 }
    },
    // LAYOUT ELEMENTS
    {
      type: 'rich-text',
      category: 'Elements',
      name: 'Heading & Paragraph Block',
      icon: 'bi-text-paragraph',
      description: 'Clean standalone heading and body text block.',
      defaultContent: {
        heading: 'Section Heading',
        paragraph: 'Write clear, helpful information here. Click directly on the canvas to edit this text inline or customize it in the inspector.'
      },
      defaultStyles: { bgType: 'bg', paddingTop: 32, paddingBottom: 32 }
    },
    {
      type: 'image-block',
      category: 'Elements',
      name: 'Standalone Image Block',
      icon: 'bi-image',
      description: 'Responsive image with alt text, caption, and optional link.',
      defaultContent: {
        imageUrl: makeSvgArt('Custom Image Block', '#0284c7', '#4f46e5', 900, 420),
        imageAlt: 'Featured image',
        caption: 'Optional image caption',
        linkUrl: '',
        imageFit: 'cover',
        imageRadius: 12,
        maxWidthPx: 860
      },
      defaultStyles: { bgType: 'bg', align: 'center', paddingTop: 28, paddingBottom: 28 }
    },
    {
      type: 'divider-spacer',
      category: 'Elements',
      name: 'Divider / Spacer',
      icon: 'bi-hr',
      description: 'Visual separator line or vertical whitespace.',
      defaultContent: {
        showLine: true,
        heightPx: 24
      },
      defaultStyles: { bgType: 'bg', paddingTop: 12, paddingBottom: 12 }
    }
  ];

  function createSection(type, overrides = {}) {
    const def = COMPONENT_DEFINITIONS.find((c) => c.type === type) || COMPONENT_DEFINITIONS[0];
    return {
      id: uid('sec'),
      componentType: def.type,
      label: overrides.label || def.name,
      content: JSON.parse(JSON.stringify({ ...def.defaultContent, ...(overrides.content || {}) })),
      styles: JSON.parse(JSON.stringify({ ...DEFAULT_STYLES, ...(def.defaultStyles || {}), ...(overrides.styles || {}) })),
      responsive: JSON.parse(JSON.stringify({ ...DEFAULT_RESPONSIVE, ...(overrides.responsive || {}) })),
      visibility: { desktop: true, tablet: true, mobile: true, ...(overrides.visibility || {}) },
      hidden: false,
      locked: false
    };
  }

  const TEMPLATES = [
    {
      id: 'business-pro',
      name: 'Modern Business Pro',
      category: 'Business Website',
      themeId: 'corporate-blue',
      tagline: '4-page complete business website with Hero, Services, Pricing, FAQ & Contact.',
      buildPages: (brand) => [
        {
          id: uid('pg'), title: 'Home', slug: 'index', isHome: true, showInNav: true,
          seo: { title: `${brand} — Home`, description: `${brand} official website`, keywords: 'business, services', canonical: '', ogTitle: brand, ogDescription: 'Professional services & solutions', ogImage: '', robots: 'index,follow', customHead: '' },
          sections: [
            createSection('hero-split', { content: { heading: `Grow Your Business With ${brand}`, primaryBtnText: 'Get Free Quote', primaryBtnUrl: 'contact.html' } }),
            createSection('stats-counter'),
            createSection('features-grid'),
            createSection('testimonials'),
            createSection('cta-banner')
          ]
        },
        {
          id: uid('pg'), title: 'About', slug: 'about', isHome: false, showInNav: true,
          seo: { title: `About — ${brand}`, description: `Learn more about ${brand}`, keywords: 'about, team', canonical: '', ogTitle: `About ${brand}`, ogDescription: '', ogImage: '', robots: 'index,follow', customHead: '' },
          sections: [
            createSection('hero-full', { content: { badge: 'Our Story', heading: `About ${brand}`, subheading: 'Committed to excellence, transparency, and long-term client success.', primaryBtnText: 'Contact Us', primaryBtnUrl: 'contact.html', secondaryBtnText: 'View Services', secondaryBtnUrl: 'services.html' } }),
            createSection('about-split'),
            createSection('team-members')
          ]
        },
        {
          id: uid('pg'), title: 'Services', slug: 'services', isHome: false, showInNav: true,
          seo: { title: `Services — ${brand}`, description: `Services offered by ${brand}`, keywords: 'services, pricing', canonical: '', ogTitle: `Services — ${brand}`, ogDescription: '', ogImage: '', robots: 'index,follow', customHead: '' },
          sections: [
            createSection('services-grid'),
            createSection('pricing-plans'),
            createSection('faq-accordion')
          ]
        },
        {
          id: uid('pg'), title: 'Contact', slug: 'contact', isHome: false, showInNav: true,
          seo: { title: `Contact — ${brand}`, description: `Contact ${brand}`, keywords: 'contact, inquiry', canonical: '', ogTitle: `Contact ${brand}`, ogDescription: '', ogImage: '', robots: 'index,follow', customHead: '' },
          sections: [
            createSection('contact-form', { content: { heading: `Contact ${brand}` } })
          ]
        }
      ]
    },
    {
      id: 'agency-creative',
      name: 'Digital & Creative Agency',
      category: 'Digital Agency Website',
      themeId: 'creative-purple',
      tagline: 'Vibrant portfolio & agency multi-page site with gallery and process steps.',
      buildPages: (brand) => [
        {
          id: uid('pg'), title: 'Home', slug: 'index', isHome: true, showInNav: true,
          seo: { title: `${brand} — Digital Agency`, description: `${brand} creative digital studio`, keywords: 'agency, design, marketing', canonical: '', ogTitle: brand, ogDescription: '', ogImage: '', robots: 'index,follow', customHead: '' },
          sections: [
            createSection('hero-full', { content: { badge: 'Creative Studio', heading: `${brand} Crafts Memorable Digital Experiences`, primaryBtnText: 'Start a Project', primaryBtnUrl: 'contact.html', secondaryBtnText: 'View Work', secondaryBtnUrl: 'portfolio.html' } }),
            createSection('features-grid', { content: { heading: 'Capabilities Built for Impact' } }),
            createSection('timeline-steps'),
            createSection('cta-banner')
          ]
        },
        {
          id: uid('pg'), title: 'Portfolio', slug: 'portfolio', isHome: false, showInNav: true,
          seo: { title: `Portfolio — ${brand}`, description: `Recent work by ${brand}`, keywords: 'portfolio, projects', canonical: '', ogTitle: '', ogDescription: '', ogImage: '', robots: 'index,follow', customHead: '' },
          sections: [
            createSection('image-gallery'),
            createSection('testimonials')
          ]
        },
        {
          id: uid('pg'), title: 'Contact', slug: 'contact', isHome: false, showInNav: true,
          seo: { title: `Contact — ${brand}`, description: '', keywords: '', canonical: '', ogTitle: '', ogDescription: '', ogImage: '', robots: 'index,follow', customHead: '' },
          sections: [createSection('contact-form')]
        }
      ]
    },
    {
      id: 'restaurant-bistro',
      name: 'Restaurant & Cafe Bistro',
      category: 'Restaurant Website',
      themeId: 'warm-business',
      tagline: 'Warm hospitality site with signature menu highlights, gallery, and table inquiry.',
      buildPages: (brand) => [
        {
          id: uid('pg'), title: 'Home', slug: 'index', isHome: true, showInNav: true,
          seo: { title: `${brand} — Fresh Dining & Cafe`, description: `Welcome to ${brand}`, keywords: 'restaurant, menu, dining', canonical: '', ogTitle: brand, ogDescription: '', ogImage: '', robots: 'index,follow', customHead: '' },
          sections: [
            createSection('hero-split', { content: { badge: 'Freshly Prepared Daily', heading: `Authentic Flavors at ${brand}`, subheading: 'Crafted with seasonal ingredients, warm hospitality, and memorable dining.', primaryBtnText: 'Book / Inquire', primaryBtnUrl: 'contact.html', secondaryBtnText: 'Explore Menu', secondaryBtnUrl: 'menu.html', imageUrl: makeSvgArt('Signature Dishes', '#ea580c', '#f59e0b') } }),
            createSection('image-gallery', { content: { eyebrow: 'Chef Specials', heading: 'Our Signature Creations' } }),
            createSection('testimonials')
          ]
        },
        {
          id: uid('pg'), title: 'Menu', slug: 'menu', isHome: false, showInNav: true,
          seo: { title: `Menu — ${brand}`, description: '', keywords: '', canonical: '', ogTitle: '', ogDescription: '', ogImage: '', robots: 'index,follow', customHead: '' },
          sections: [
            createSection('services-grid', { content: { eyebrow: 'Our Kitchen', heading: 'Popular Menu Categories' } })
          ]
        },
        {
          id: uid('pg'), title: 'Contact', slug: 'contact', isHome: false, showInNav: true,
          seo: { title: `Visit Us — ${brand}`, description: '', keywords: '', canonical: '', ogTitle: '', ogDescription: '', ogImage: '', robots: 'index,follow', customHead: '' },
          sections: [createSection('contact-form', { content: { heading: 'Reserve a Table or Order Inquiry', submitText: 'Send Table Inquiry' } })]
        }
      ]
    },
    {
      id: 'medical-clinic',
      name: 'Medical & Healthcare Clinic',
      category: 'Medical/Healthcare Website',
      themeId: 'nature-green',
      tagline: 'Clean, reassuring healthcare clinic website with doctors, treatments, and appointment inquiry.',
      buildPages: (brand) => [
        {
          id: uid('pg'), title: 'Home', slug: 'index', isHome: true, showInNav: true,
          seo: { title: `${brand} — Healthcare Clinic`, description: '', keywords: 'clinic, doctor, health', canonical: '', ogTitle: brand, ogDescription: '', ogImage: '', robots: 'index,follow', customHead: '' },
          sections: [
            createSection('hero-split', { content: { badge: 'Compassionate Care', heading: `Trusted Healthcare at ${brand}`, subheading: 'Experienced specialists, modern diagnostics, and patient-first care.', primaryBtnText: 'Book Appointment', primaryBtnUrl: 'contact.html', secondaryBtnText: 'Our Doctors', secondaryBtnUrl: 'about.html', imageUrl: makeSvgArt('Patient First Care', '#059669', '#0ea5e9') } }),
            createSection('features-grid', { content: { eyebrow: 'Departments', heading: 'Comprehensive Medical Services' } }),
            createSection('team-members', { content: { eyebrow: 'Specialists', heading: 'Our Medical Team' } }),
            createSection('faq-accordion')
          ]
        },
        {
          id: uid('pg'), title: 'Contact', slug: 'contact', isHome: false, showInNav: true,
          seo: { title: `Appointments — ${brand}`, description: '', keywords: '', canonical: '', ogTitle: '', ogDescription: '', ogImage: '', robots: 'index,follow', customHead: '' },
          sections: [createSection('contact-form', { content: { heading: 'Request an Appointment', submitText: 'Request Appointment' } })]
        }
      ]
    },
    {
      id: 'saas-launch',
      name: 'SaaS & Product Landing',
      category: 'SaaS Website',
      themeId: 'tech-gradient',
      tagline: 'High-converting SaaS landing page with pricing, stats, and newsletter.',
      buildPages: (brand) => [
        {
          id: uid('pg'), title: 'Home', slug: 'index', isHome: true, showInNav: true,
          seo: { title: `${brand} — Modern Software Platform`, description: '', keywords: 'saas, software, product', canonical: '', ogTitle: brand, ogDescription: '', ogImage: '', robots: 'index,follow', customHead: '' },
          sections: [
            createSection('hero-full', { content: { badge: 'New Release', heading: `${brand}: Work Smarter, Ship Faster`, subheading: 'All-in-one platform built for modern teams.', primaryBtnText: 'Start Free Trial', primaryBtnUrl: 'pricing.html', secondaryBtnText: 'See Features', secondaryBtnUrl: '#features' } }),
            createSection('features-grid'),
            createSection('pricing-plans'),
            createSection('newsletter-box')
          ]
        },
        {
          id: uid('pg'), title: 'Pricing', slug: 'pricing', isHome: false, showInNav: true,
          seo: { title: `Pricing — ${brand}`, description: '', keywords: '', canonical: '', ogTitle: '', ogDescription: '', ogImage: '', robots: 'index,follow', customHead: '' },
          sections: [createSection('pricing-plans'), createSection('faq-accordion')]
        },
        {
          id: uid('pg'), title: 'Contact', slug: 'contact', isHome: false, showInNav: true,
          seo: { title: `Contact — ${brand}`, description: '', keywords: '', canonical: '', ogTitle: '', ogDescription: '', ogImage: '', robots: 'index,follow', customHead: '' },
          sections: [createSection('contact-form')]
        }
      ]
    },
    {
      id: 'blank-site',
      name: 'Blank Starter Website',
      category: 'Personal Website',
      themeId: 'modern-minimal',
      tagline: 'Clean single-page blank canvas ready for custom drag-and-drop sections.',
      buildPages: (brand) => [
        {
          id: uid('pg'), title: 'Home', slug: 'index', isHome: true, showInNav: true,
          seo: { title: `${brand}`, description: '', keywords: '', canonical: '', ogTitle: brand, ogDescription: '', ogImage: '', robots: 'index,follow', customHead: '' },
          sections: [
            createSection('hero-split', { content: { heading: `Welcome to ${brand}`, subheading: 'Start adding sections from the left panel or click any text to edit inline.' } })
          ]
        }
      ]
    }
  ];

  function createProjectFromTemplate({
    name = 'My Website',
    category = 'Business Website',
    brandName = 'My Brand',
    description = 'Created with V-SmartApp Website Builder',
    logo = '',
    primaryColor = '',
    secondaryColor = '',
    themeId = 'corporate-blue',
    templateId = 'business-pro'
  } = {}) {
    const tpl = TEMPLATES.find((t) => t.id === templateId) || TEMPLATES[0];
    const preset = THEME_PRESETS.find((t) => t.id === (themeId || tpl.themeId)) || THEME_PRESETS[0];
    const pages = tpl.buildPages(brandName || name);
    const navigation = pages.filter((p) => p.showInNav).map((p) => ({
      id: uid('nav'),
      label: p.title,
      type: 'page', // 'page' | 'external'
      pageId: p.id,
      url: `${p.slug}.html`,
      visible: true,
      children: []
    }));

    return {
      id: uid('wb'),
      name: String(name || 'My Website').trim(),
      category: category || tpl.category,
      description: String(description || ''),
      status: 'draft', // 'draft' | 'exported'
      version: 1,
      theme: {
        ...preset,
        primary: primaryColor || preset.primary,
        secondary: secondaryColor || preset.secondary
      },
      globalSettings: {
        brandName: String(brandName || name || 'My Brand').trim(),
        logo: logo || '',
        favicon: logo || '',
        baseUrl: '',
        navStyle: 'sticky', // 'simple' | 'sticky' | 'centered' | 'transparent'
        ctaText: 'Contact',
        ctaUrl: pages.some((p) => p.slug === 'contact') ? 'contact.html' : `${pages[0].slug}.html`,
        showCta: true,
        announcementBar: '',
        footerText: `© ${new Date().getFullYear()} ${String(brandName || name).trim()}. All rights reserved.`,
        footerColumns: true,
        customCss: '',
        customJs: '',
        includeGoogleFonts: false
      },
      navigation,
      pages,
      assets: [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
  }

  return {
    uid,
    CATEGORIES,
    FONT_OPTIONS,
    THEME_PRESETS,
    COMPONENT_DEFINITIONS,
    TEMPLATES,
    makeSvgArt,
    createSection,
    createProjectFromTemplate
  };
})();
