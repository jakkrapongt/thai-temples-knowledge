/**
 * build.js — Thai Temple Addresses static generator
 * Reads source data from thai-address-places and generates:
 *   - data/ aggregate files (JSON, NDJSON, CSV)
 *   - temples/ hierarchy with README.md + data files per level
 *   - docs/ AI-friendly files (llms.txt, llms-full per province)
 *   - Root README.md
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import ejs from 'ejs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// === Configuration ===
const SOURCE_DIR = path.resolve(__dirname, '../../thai-address-places');
const GEO_DATA = path.join(SOURCE_DIR, 'node_modules/thai-data-core/data/thai-geography.json');
const TEMPLES_DIR = path.join(SOURCE_DIR, 'data/temples');
const OUTPUT_DIR = path.resolve(__dirname, '..');
const TEMPLATES_DIR = path.join(__dirname, 'templates');
const AI_CONTENT_DIR = path.join(__dirname, 'ai-content');

const GITHUB_USER = 'jakkrapongt';
const GITHUB_REPO = 'thai-temples-knowledge';
const GITHUB_RAW = `https://raw.githubusercontent.com/${GITHUB_USER}/${GITHUB_REPO}/main`;
const GITHUB_URL = `https://github.com/${GITHUB_USER}/${GITHUB_REPO}`;
const TODAY = new Date().toISOString().split('T')[0];

// === Utilities ===
function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function createSlug(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function renderTemplate(name, data) {
  const tplPath = path.join(TEMPLATES_DIR, `${name}.ejs`);
  const tpl = fs.readFileSync(tplPath, 'utf8');
  return ejs.render(tpl, data, { filename: tplPath });
}

function loadAiContent(filename) {
  const p = path.join(AI_CONTENT_DIR, filename);
  if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8').trim();
  return '';
}

// Map Thai denomination to English
const DENOMINATION_MAP = {
  'มหานิกาย': 'maha_nikaya',
  'ธรรมยุต': 'dhammayuttika_nikaya',
  'อนัมนิกาย': 'annam_nikaya',
  'จีนนิกาย': 'chinese_nikaya',
};

// Map Thai type to English
const TYPE_MAP = {
  'วัดราษฎร์': 'common_temple',
  'พระอารามหลวง': 'royal_temple',
};

// CSV escaping
function csvEscape(val) {
  if (val == null) return '';
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

// === Step 1: Load source data ===
console.log('Step 1: Loading source data...');

const geo = JSON.parse(fs.readFileSync(GEO_DATA, 'utf8'));

// Index geography
const provinceMap = new Map();
geo.provinces.forEach(p => provinceMap.set(p.id, p));

const districtMap = new Map();
geo.districts.forEach(d => districtMap.set(d.id, d));

const subdistrictMap = new Map();
geo.subdistricts.forEach(s => subdistrictMap.set(s.id, s));

// Load all temples
let rawTemples = [];
const templeFiles = fs.readdirSync(TEMPLES_DIR).filter(f => f.endsWith('.json'));
for (const f of templeFiles) {
  const data = JSON.parse(fs.readFileSync(path.join(TEMPLES_DIR, f), 'utf8'));
  rawTemples = rawTemples.concat(data);
}
console.log(`  Loaded ${rawTemples.length} temples from ${templeFiles.length} province files`);

// === Step 2: Transform to target schema ===
console.log('Step 2: Transforming to target schema...');

function buildFullAddressTh(temple, sub, dist, prov) {
  const parts = [];
  if (temple.address_th) parts.push(temple.address_th.trim());
  if (sub) parts.push(sub.name_th);
  if (dist) parts.push(dist.name_th);
  if (prov) parts.push(prov.name_th);
  const zip = sub ? sub.zip_code : '';
  if (zip) parts.push(zip);
  return parts.join(' ');
}

function buildFullAddressEn(temple, sub, dist, prov) {
  const parts = [];
  if (temple.address_en) parts.push(temple.address_en.trim());
  if (sub) parts.push(sub.name_en);
  if (dist) parts.push(dist.name_en);
  if (prov) parts.push(prov.name_en);
  const zip = sub ? sub.zip_code : '';
  if (zip) parts.push(zip);
  return parts.join(', ');
}

const temples = rawTemples.map(t => {
  const prov = provinceMap.get(t.province_id);
  const dist = districtMap.get(t.district_id);
  const sub = subdistrictMap.get(t.subdistrict_id);

  return {
    id: t.id,
    name: {
      th: t.name_th,
      en: t.name_en,
    },
    address: {
      en_full: buildFullAddressEn(t, sub, dist, prov),
      th_full: buildFullAddressTh(t, sub, dist, prov),
      subdistrict: sub ? {
        th: sub.name_th,
        en: sub.name_en,
        slug: createSlug(sub.name_en),
      } : { th: '', en: '', slug: '' },
      district: dist ? {
        th: dist.name_th,
        en: dist.name_en,
        slug: createSlug(dist.name_en),
      } : { th: '', en: '', slug: '' },
      province: {
        th: prov ? prov.name_th : '',
        en: prov ? prov.name_en : '',
        slug: prov ? createSlug(prov.name_en) : '',
        code: t.province_id,
      },
      postal_code: sub ? sub.zip_code : '',
    },
    classification: {
      type: t.type_th || '',
      type_en: TYPE_MAP[t.type_th] || 'common_temple',
      denomination: t.sect || '',
      denomination_en: DENOMINATION_MAP[t.sect] || '',
    },
    source: {
      url: `https://wat-thai.org/temple/${t.slug}`,
    },
  };
}).sort((a, b) => a.id.localeCompare(b.id));

console.log(`  Transformed ${temples.length} temples`);

// === Step 3: Build indexes ===
console.log('Step 3: Building indexes...');

const templesByProvince = new Map();
const templesByDistrict = new Map();
const templesBySubdistrict = new Map();

temples.forEach(t => {
  const pCode = t.address.province.code;
  const dSlug = t.address.district.slug;
  const sSlug = t.address.subdistrict.slug;
  const pSlug = t.address.province.slug;

  const pKey = pCode;
  if (!templesByProvince.has(pKey)) templesByProvince.set(pKey, []);
  templesByProvince.get(pKey).push(t);

  const dKey = `${pCode}|${dSlug}`;
  if (!templesByDistrict.has(dKey)) templesByDistrict.set(dKey, []);
  templesByDistrict.get(dKey).push(t);

  const sKey = `${pCode}|${dSlug}|${sSlug}`;
  if (!templesBySubdistrict.has(sKey)) templesBySubdistrict.set(sKey, []);
  templesBySubdistrict.get(sKey).push(t);
});

// === Step 4: Generate aggregate data files ===
console.log('Step 4: Generating aggregate data files...');

const dataDir = path.join(OUTPUT_DIR, 'data');
ensureDir(dataDir);

// all-temples.json
fs.writeFileSync(path.join(dataDir, 'all-temples.json'), JSON.stringify(temples, null, 2));

// all-temples.ndjson
const ndjsonLines = temples.map(t => JSON.stringify(t));
fs.writeFileSync(path.join(dataDir, 'all-temples.ndjson'), ndjsonLines.join('\n') + '\n');

// all-temples.csv
const CSV_HEADERS = [
  'id', 'name.th', 'name.en',
  'address.en_full', 'address.th_full',
  'address.province.th', 'address.province.en', 'address.province.code',
  'address.district.th', 'address.district.en',
  'address.subdistrict.th', 'address.subdistrict.en',
  'address.postal_code',
  'classification.type', 'classification.type_en',
  'classification.denomination', 'classification.denomination_en',
  'source.url',
];

function templeToCsvRow(t) {
  return [
    t.id, t.name.th, t.name.en,
    t.address.en_full, t.address.th_full,
    t.address.province.th, t.address.province.en, t.address.province.code,
    t.address.district.th, t.address.district.en,
    t.address.subdistrict.th, t.address.subdistrict.en,
    t.address.postal_code,
    t.classification.type, t.classification.type_en,
    t.classification.denomination, t.classification.denomination_en,
    t.source.url,
  ].map(csvEscape).join(',');
}

const csvContent = [CSV_HEADERS.join(','), ...temples.map(templeToCsvRow)].join('\n') + '\n';
fs.writeFileSync(path.join(dataDir, 'all-temples.csv'), csvContent);

// provinces.json
function computeStats(templeList) {
  const byType = {};
  const byDenom = {};
  templeList.forEach(t => {
    const te = t.classification.type_en || 'common_temple';
    byType[te] = (byType[te] || 0) + 1;
    const de = t.classification.denomination_en;
    if (de) byDenom[de] = (byDenom[de] || 0) + 1;
  });
  return { by_type: byType, by_denomination: byDenom };
}

const provincesData = geo.provinces.map(p => {
  const pts = templesByProvince.get(p.id) || [];
  const districts = geo.districts.filter(d => d.province_id === p.id);
  return {
    code: p.id,
    slug: createSlug(p.name_en),
    name: { th: p.name_th, en: p.name_en },
    temple_count: pts.length,
    district_count: districts.length,
    stats: computeStats(pts),
  };
}).sort((a, b) => a.code.localeCompare(b.code));

fs.writeFileSync(path.join(dataDir, 'provinces.json'), JSON.stringify(provincesData, null, 2));

// districts.json
const districtsData = geo.districts.map(d => {
  const dSlug = createSlug(d.name_en);
  const pSlug = createSlug(d.province_name_en);
  const key = `${d.province_id}|${dSlug}`;
  const dts = templesByDistrict.get(key) || [];
  const subs = geo.subdistricts.filter(s => s.district_id === d.id);
  const subsWithTemples = subs.filter(s => {
    const sKey = `${d.province_id}|${dSlug}|${createSlug(s.name_en)}`;
    return (templesBySubdistrict.get(sKey) || []).length > 0;
  });
  return {
    id: d.id,
    slug: dSlug,
    name: { th: d.name_th, en: d.name_en },
    province_code: d.province_id,
    province_slug: pSlug,
    temple_count: dts.length,
    subdistrict_count: subsWithTemples.length,
  };
}).sort((a, b) => a.id.localeCompare(b.id));

fs.writeFileSync(path.join(dataDir, 'districts.json'), JSON.stringify(districtsData, null, 2));

// subdistricts.json
const subdistrictsData = [];
geo.subdistricts.forEach(s => {
  const dist = districtMap.get(s.district_id);
  if (!dist) return;
  const dSlug = createSlug(dist.name_en);
  const sSlug = createSlug(s.name_en);
  const key = `${s.province_id}|${dSlug}|${sSlug}`;
  const sts = templesBySubdistrict.get(key) || [];
  if (sts.length === 0) return; // skip empty subdistricts
  subdistrictsData.push({
    id: s.id,
    slug: sSlug,
    name: { th: s.name_th, en: s.name_en },
    district_id: s.district_id,
    district_slug: dSlug,
    province_code: s.province_id,
    province_slug: createSlug(s.province_name_en || dist.province_name_en),
    temple_count: sts.length,
  });
});
subdistrictsData.sort((a, b) => a.id.localeCompare(b.id));

fs.writeFileSync(path.join(dataDir, 'subdistricts.json'), JSON.stringify(subdistrictsData, null, 2));

console.log(`  provinces: ${provincesData.length}, districts: ${districtsData.length}, subdistricts: ${subdistrictsData.length}`);

// === Step 5: Generate hierarchy ===
console.log('Step 5: Generating hierarchy...');

const templesDir = path.join(OUTPUT_DIR, 'temples');
ensureDir(templesDir);

function writeDataFiles(dir, templeList) {
  fs.writeFileSync(path.join(dir, 'temples.json'), JSON.stringify(templeList, null, 2));
  fs.writeFileSync(path.join(dir, 'temples.csv'),
    [CSV_HEADERS.join(','), ...templeList.map(templeToCsvRow)].join('\n') + '\n');
  fs.writeFileSync(path.join(dir, 'temples.ndjson'),
    templeList.map(t => JSON.stringify(t)).join('\n') + '\n');
}

// temples/README.md (provinces index)
const templesIndexReadme = renderTemplate('temples-index', {
  provinces: provincesData,
  totalTemples: temples.length,
  aiIntro: loadAiContent('temples-index-intro.md'),
});
fs.writeFileSync(path.join(templesDir, 'README.md'), templesIndexReadme);

// Per province
let provinceCount = 0;
let districtCount = 0;
let subdistrictCount = 0;

for (const prov of provincesData) {
  const provDir = path.join(templesDir, prov.slug);
  ensureDir(provDir);

  const provTemples = templesByProvince.get(prov.code) || [];
  writeDataFiles(provDir, provTemples);

  // Get districts for this province
  const provDistricts = districtsData
    .filter(d => d.province_code === prov.code)
    .sort((a, b) => a.name.en.localeCompare(b.name.en));

  const provReadme = renderTemplate('province-readme', {
    province: prov,
    districts: provDistricts,
    temples: provTemples,
    totalTemples: provTemples.length,
    aiContext: loadAiContent(`province-${prov.slug}-context.md`),
  });
  fs.writeFileSync(path.join(provDir, 'README.md'), provReadme);
  provinceCount++;

  // Per district
  for (const dist of provDistricts) {
    const distDir = path.join(provDir, dist.slug);
    ensureDir(distDir);

    const dKey = `${prov.code}|${dist.slug}`;
    const distTemples = templesByDistrict.get(dKey) || [];
    writeDataFiles(distDir, distTemples);

    // Get subdistricts for this district
    const distSubdistricts = subdistrictsData
      .filter(s => s.district_id === dist.id && s.province_code === prov.code)
      .sort((a, b) => a.name.en.localeCompare(b.name.en));

    const distReadme = renderTemplate('district-readme', {
      province: prov,
      district: dist,
      subdistricts: distSubdistricts,
      temples: distTemples,
      totalTemples: distTemples.length,
    });
    fs.writeFileSync(path.join(distDir, 'README.md'), distReadme);
    districtCount++;

    // Per subdistrict
    for (const sub of distSubdistricts) {
      const subDir = path.join(distDir, sub.slug);
      ensureDir(subDir);

      const sKey = `${prov.code}|${dist.slug}|${sub.slug}`;
      const subTemples = templesBySubdistrict.get(sKey) || [];

      // subdistrict: json + csv only (no ndjson)
      fs.writeFileSync(path.join(subDir, 'temples.json'), JSON.stringify(subTemples, null, 2));
      fs.writeFileSync(path.join(subDir, 'temples.csv'),
        [CSV_HEADERS.join(','), ...subTemples.map(templeToCsvRow)].join('\n') + '\n');

      const subReadme = renderTemplate('subdistrict-readme', {
        province: prov,
        district: dist,
        subdistrict: sub,
        temples: subTemples,
        totalTemples: subTemples.length,
      });
      fs.writeFileSync(path.join(subDir, 'README.md'), subReadme);
      subdistrictCount++;
    }
  }
}

console.log(`  Generated: ${provinceCount} provinces, ${districtCount} districts, ${subdistrictCount} subdistricts`);

// === Step 6: Generate AI files ===
console.log('Step 6: Generating AI files...');

const docsDir = path.join(OUTPUT_DIR, 'docs');
ensureDir(docsDir);

const llmsTxt = renderTemplate('llms-txt', {
  provinces: provincesData,
  totalTemples: temples.length,
  lastUpdated: TODAY,
  githubUser: GITHUB_USER,
  githubRepo: GITHUB_REPO,
  githubRaw: GITHUB_RAW,
  githubUrl: GITHUB_URL,
});
fs.writeFileSync(path.join(docsDir, 'llms.txt'), llmsTxt);

// llms-full per province
const llmsFullDir = path.join(docsDir, 'llms-full');
ensureDir(llmsFullDir);

// llms-full.txt (top-level summary)
const llmsFullTxt = renderTemplate('llms-full-txt', {
  provinces: provincesData,
  totalTemples: temples.length,
  lastUpdated: TODAY,
  githubUser: GITHUB_USER,
  githubRepo: GITHUB_REPO,
  githubUrl: GITHUB_URL,
});
fs.writeFileSync(path.join(docsDir, 'llms-full.txt'), llmsFullTxt);

// Per-province llms-full files
for (const prov of provincesData) {
  const provTemples = templesByProvince.get(prov.code) || [];
  const provDistricts = districtsData.filter(d => d.province_code === prov.code);
  const provSubdistricts = subdistrictsData.filter(s => s.province_code === prov.code);

  const content = renderTemplate('llms-full-province', {
    province: prov,
    districts: provDistricts,
    subdistricts: provSubdistricts,
    temples: provTemples,
    templesByDistrict,
    templesBySubdistrict,
    createSlug,
    lastUpdated: TODAY,
  });
  fs.writeFileSync(path.join(llmsFullDir, `${prov.slug}.txt`), content);
}

// methodology.md
const methodology = loadAiContent('methodology.md');
if (methodology) {
  fs.writeFileSync(path.join(docsDir, 'methodology.md'), methodology);
}

// === Step 7: Generate root README ===
console.log('Step 7: Generating root README...');

const rootReadme = renderTemplate('root-readme', {
  provinces: provincesData,
  totalTemples: temples.length,
  totalProvinces: provincesData.length,
  totalDistricts: districtsData.length,
  totalSubdistricts: subdistrictsData.length,
  lastUpdated: TODAY,
  githubUser: GITHUB_USER,
  githubRepo: GITHUB_REPO,
  githubRaw: GITHUB_RAW,
  githubUrl: GITHUB_URL,
  aiIntro: loadAiContent('root-intro.md'),
});
fs.writeFileSync(path.join(OUTPUT_DIR, 'README.md'), rootReadme);

// === Done ===
console.log(`\nBuild complete!`);
console.log(`  Total temples: ${temples.length}`);
console.log(`  Provinces: ${provinceCount}`);
console.log(`  Districts: ${districtCount}`);
console.log(`  Subdistricts: ${subdistrictCount}`);
console.log(`  Output: ${OUTPUT_DIR}`);
