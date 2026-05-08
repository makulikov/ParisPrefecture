'use strict';

// Ported from prefecture-monitor-old/content.js (lines 305-400).
// Strings with `:contains("…")` aren't valid CSS — the worker resolves
// them in the page context via a helper, see findByText() below.

const PAGE_PATTERNS = {
  home:         /\/demarche\/\d+\/?$/,
  cgu:          /\/cgu\/?/,
  creneau:      /\/creneau\/?/,
  formulaire:   /\/formulaire\//,
  confirmation: /\/confirmation\//,
};

const SITE_SELECTORS = {
  // home page
  startButton: [
    { contains: 'Prendre un rendez-vous', tags: ['span', 'a'] },
    { css: '.q-btn', contains: 'Prendre' },
  ],

  // cgu / captcha page
  captchaInput:   '#captchaFormulaireExtInput',
  captchaImage:   'img[src*="captcha"], img.captchaImg, .captcha img, img[alt*="captcha"], img[id*="captcha"]',
  captchaRefresh: 'button[class*="refresh"], a[class*="refresh"], [onclick*="captcha"], button[title*="refresh"], .captcha-refresh',

  // generic next button (Suivant / Valider …)
  nextButton: [
    { contains: 'Suivant',  tags: ['button', 'span'] },
    { contains: 'Valider',  tags: ['button', 'span'] },
  ],

  // creneau page
  weekNavNext: [
    { contains: 'semaine suivante', tags: ['button', 'span'] },
    { css: '.navigationSemaine:last-child' },
    { css: 'i.ri-arrow-right-s-line' },
  ],
  nextAvailability: [
    { contains: 'Prochaine disponibilité', tags: ['button', 'span'] },
  ],
  noSlotsTexts: [
    'aucun créneau disponible',
    'pas de créneau disponible',
    'aucune disponibilité',
  ],

  // success
  successTexts: [
    'votre rendez-vous est confirmé',
    'rendez-vous a été confirmé',
    'réservation confirmée avec succès',
    'votre rendez-vous a bien été enregistré',
  ],
};

// Maps profile fields → name/id/placeholder/label substrings to find them.
// Ported from fillForms() in content.js.
const FIELD_PATTERNS = [
  { field: 'firstName',  patterns: ['prénom', 'prenom', 'firstname', 'first_name', 'first-name'] },
  { field: 'lastName',   patterns: ['nom', 'lastname', 'last_name', 'last-name', 'family'] },
  { field: 'email',      patterns: ['email', 'mail', 'courriel'] },
  { field: 'phone',      patterns: ['phone', 'téléphone', 'telephone', 'tel ', 'mobile', 'portable'] },
  { field: 'birthDate',  patterns: ['naissance', 'birth', 'date_naissance', 'dob'] },
  { field: 'birthPlace', patterns: ['lieu', 'place', 'ville_naissance'] },
  { field: 'address',    patterns: ['adresse', 'address', 'rue', 'street'] },
  { field: 'postalCode', patterns: ['postal', 'code_postal', 'zip', 'cp'] },
  { field: 'city',       patterns: ['ville', 'city', 'commune'] },
  { field: 'passport',   patterns: ['passeport', 'passport'] },
  { field: 'visa',       patterns: ['visa', 'titre', 'sejour'] },
  { field: 'agdref',     patterns: ['agdref', 'étranger', 'etranger', 'numero_etranger'] },
];

function classifyUrl(url) {
  if (PAGE_PATTERNS.confirmation.test(url)) return 'confirmation';
  if (PAGE_PATTERNS.formulaire.test(url))   return 'formulaire';
  if (PAGE_PATTERNS.creneau.test(url))      return 'creneau';
  if (PAGE_PATTERNS.cgu.test(url))          return 'cgu';
  if (PAGE_PATTERNS.home.test(url))         return 'home';
  return 'unknown';
}

module.exports = { PAGE_PATTERNS, SITE_SELECTORS, FIELD_PATTERNS, classifyUrl };
