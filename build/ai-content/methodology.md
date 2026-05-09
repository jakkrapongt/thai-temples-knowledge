# Methodology

## Data Source

This dataset is sourced from [wat-thai.org](https://wat-thai.org), a comprehensive
directory of Thai Buddhist temples maintained with data from Thailand's
National Office of Buddhism (สำนักงานพระพุทธศาสนาแห่งชาติ).

## Data Processing

1. **Extraction**: Temple records were extracted from the wat-thai.org database,
   including Thai names, addresses, temple types, and Buddhist denominations.

2. **Romanization**: Thai temple names were transliterated to English using the
   Royal Thai General System of Transcription (RTGS), with manual corrections
   for well-known temples with established English names.

3. **Address Construction**: Full postal addresses were assembled by combining
   street-level address data with the Thai administrative hierarchy
   (subdistrict, district, province, postal code).

4. **Hierarchy Mapping**: Each temple was mapped to Thailand's administrative
   divisions using official codes:
   - Province (จังหวัด): 2-digit code (77 provinces)
   - District (อำเภอ/เขต): 4-digit code (928 districts)
   - Subdistrict (ตำบล/แขวง): 6-digit code (7,364 subdistricts)

5. **Validation**: All records were validated against the JSON Schema
   (`data/schema.json`) to ensure completeness and consistency.

## Classification

Temples are classified along two axes:

- **Type**: วัดราษฎร์ (Common Temple) or พระอารามหลวง (Royal Temple)
- **Denomination**: มหานิกาย (Maha Nikaya), ธรรมยุต (Dhammayuttika Nikaya),
  อนัมนิกาย (Annam Nikaya), or จีนนิกาย (Chinese Nikaya)

## Updates

This dataset is periodically updated to reflect changes in the wat-thai.org
source data. The build process is idempotent: the same input data always
produces the same output.

## Limitations

- Addresses reflect official registration data and may not include recent
  changes not yet updated in the source.
- English transliterations follow RTGS conventions but may differ from
  locally used spellings.
- GPS coordinates are approximate and sourced from geocoding services.
