import Papa from 'papaparse'
import { supabase } from './supabaseClient.js'

const bidangValid = new Set([
  'Dayasos',
  'Rehsos',
  'UPTD PPA',
  'KHP2HA',
  'P3A',
  'PSKB'
])

const csvFields = {
  latitude: ['latitude', 'lat', 'lintang'],
  longitude: ['longitude', 'long', 'lon', 'lng', 'bujur'],
  namaLokasi: ['nama_lokasi', 'nama lokasi', 'lokasi', 'nama_tempat', 'location', 'Nama LKS'],
  tahunKegiatan: ['tahun_kegiatan', 'tahun kegiatan', 'tahun', 'year', 'Tahun Berdiri LKS'],
  detailInformasi: ['detail_informasi', 'detail informasi'],
  kategori: ['jenis_kategori', 'jenis kategori', 'kategori']
}

const reservedHeaders = new Set([
  'id',
  ...Object.values(csvFields).flat().map(normalizeHeader)
])

function normalizeHeader(header) {
  return String(header).toLowerCase().replace(/[^a-z0-9]/g, '')
}

function getCsvValue(row, aliases) {
  const normalizedRow = new Map(
    Object.entries(row).map(([header, value]) => [normalizeHeader(header), value])
  )

  for (const alias of aliases) {
    const value = normalizedRow.get(normalizeHeader(alias))
    if (value !== undefined && String(value).trim() !== '') {
      return String(value).trim()
    }
  }

  return ''
}

function parseCsvFile(file) {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (header) => header.trim(),
      complete: (result) => {
        if (result.errors.length > 0) {
          const errors = result.errors
            .map(({ code, message }) => `${code}: ${message}`)
            .join('; ')
          reject(new Error(`Format CSV tidak valid: ${errors}`))
          return
        }

        if (!result.meta.fields?.length) {
          reject(new Error('CSV harus memiliki baris header dan data.'))
          return
        }

        resolve(result.data)
      },
      error: (error) => reject(new Error(`Gagal membaca CSV: ${error.message}`))
    })
  })
}

async function parseSpreadsheetFile(file) {
  const extension = file.name.split('.').pop()?.toLowerCase()

  if (extension === 'csv') {
    return parseCsvFile(file)
  }
  if (extension === 'xlsx' || extension === 'xls') {
    const XLSX = await import('xlsx')
    const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' })
    const firstSheetName = workbook.SheetNames[0]
    if (!firstSheetName) {
      throw new Error('Berkas Excel tidak memiliki sheet.')
    }
    return XLSX.utils.sheet_to_json(workbook.Sheets[firstSheetName], {
      defval: '',
      raw: true
    })
  }

  throw new Error('Format file tidak didukung. Pilih file .csv, .xlsx, atau .xls.')
}

function getDetailInformasi(row, rowNumber, errors, jenisKategori) {
  const detailText = getCsvValue(row, csvFields.detailInformasi)
  let detail = {}

  if (detailText) {
    try {
      detail = JSON.parse(detailText)
    } catch {
      errors.push(`Baris data ${rowNumber}: detail_informasi harus berupa JSON yang valid.`)
      return null
    }

    if (!detail || typeof detail !== 'object' || Array.isArray(detail)) {
      errors.push(`Baris data ${rowNumber}: detail_informasi harus berupa objek JSON.`)
      return null
    }
  }

  const extraFields = Object.fromEntries(
    Object.entries(row).filter(([header, value]) =>
      !reservedHeaders.has(normalizeHeader(header)) &&
      String(value ?? '').trim() !== ''
    )
  )

  return {
    ...detail,
    ...extraFields,
    ...(jenisKategori ? { jenis_kategori: jenisKategori } : {})
  }
}

function mapSpreadsheetRow(row, rowNumber, namaBidang, defaultCategory, errors) {
  const latitudeText = getCsvValue(row, csvFields.latitude)
  const longitudeText = getCsvValue(row, csvFields.longitude)
  const latitude = Number(latitudeText)
  const longitude = Number(longitudeText)
  const namaLokasi = getCsvValue(row, csvFields.namaLokasi)
  const yearText = getCsvValue(row, csvFields.tahunKegiatan)
  const yearMatch = yearText.match(/\d{4}/)
  const tahunKegiatan = yearMatch ? Number(yearMatch[0]) : 2026
  const jenisKategori = getCsvValue(row, csvFields.kategori) ||
    defaultCategory ||
    (getCsvValue(row, ['Nama LKS']) ? 'Lembaga (LKS)' : '')
  const initialErrorCount = errors.length

  if (!latitudeText || !Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    errors.push(`Baris data ${rowNumber}: latitude kosong atau tidak valid (rentang -90 sampai 90).`)
  }
  if (!longitudeText || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    errors.push(`Baris data ${rowNumber}: longitude kosong atau tidak valid (rentang -180 sampai 180).`)
  }
  if (!namaLokasi) {
    errors.push(`Baris data ${rowNumber}: nama_lokasi wajib diisi.`)
  }
  if (!Number.isInteger(tahunKegiatan) || tahunKegiatan < 1900 || tahunKegiatan > 9999) {
    errors.push(`Baris data ${rowNumber}: tahun_kegiatan harus berupa tahun bulat antara 1900 dan 9999.`)
  }

  const detailInformasi = getDetailInformasi(row, rowNumber, errors, jenisKategori)
  if (errors.length > initialErrorCount) {
    return null
  }

  return {
    latitude,
    longitude,
    nama_lokasi: namaLokasi,
    nama_bidang: namaBidang,
    detail_informasi: detailInformasi,
    tahun_kegiatan: tahunKegiatan
  }
}

function getStoredCategory(details) {
  const categoryEntry = Object.entries(details ?? {}).find(([key]) =>
    ['jeniskategori', 'kategori'].includes(normalizeHeader(key))
  )
  return String(categoryEntry?.[1] ?? '').trim()
}

async function getReplacedLocationIds(namaBidang, categoriesToReplace) {
  const { data: existingLocations, error: fetchError } = await supabase
    .from('lokasi_kegiatan')
    .select('id, detail_informasi')
    .eq('nama_bidang', namaBidang)

  if (fetchError) {
    throw new Error(`Gagal memeriksa data lama di Supabase: ${fetchError.message}`)
  }

  return (existingLocations ?? [])
    .filter(({ detail_informasi }) =>
      categoriesToReplace.size === 0 ||
      categoriesToReplace.has(getStoredCategory(detail_informasi))
    )
    .map(({ id }) => id)
}

async function deleteLocationsByIds(idsToDelete) {
  for (let index = 0; index < idsToDelete.length; index += 500) {
    const { error } = await supabase
      .from('lokasi_kegiatan')
      .delete()
      .in('id', idsToDelete.slice(index, index + 500))

    if (error) {
      throw new Error(
        `Data baru sudah tersimpan, tetapi data lama gagal dihapus dari Supabase: ${error.message}`
      )
    }
  }
}

export async function importCsvToSupabase(file, namaBidang, defaultCategory = '') {
  if (!file || typeof file.arrayBuffer !== 'function') {
    throw new Error('Pilih file spreadsheet yang valid untuk diimpor.')
  }
  if (!bidangValid.has(namaBidang)) {
    throw new Error('Pilih nama bidang yang valid sebelum mengimpor.')
  }
  if (!supabase) {
    throw new Error('Supabase belum dikonfigurasi. Periksa VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY.')
  }

  const rows = await parseSpreadsheetFile(file)
  if (rows.length === 0) {
    throw new Error('File spreadsheet tidak berisi baris data.')
  }

  const errors = []
  const records = rows.map((row, index) =>
    mapSpreadsheetRow(row, index + 1, namaBidang, defaultCategory, errors)
  )

  if (errors.length > 0) {
    throw new Error(`Data spreadsheet tidak disimpan:\n${errors.join('\n')}`)
  }

  if (
    namaBidang === 'PSKB' &&
    records.some(({ detail_informasi: details }) => !getStoredCategory(details))
  ) {
    throw new Error(
      'Setiap baris PSKB harus memiliki jenis_kategori di spreadsheet atau kategori default yang dipilih.'
    )
  }

  const categoriesToReplace = new Set(
    records
      .map(({ detail_informasi: details }) => getStoredCategory(details))
      .filter(Boolean)
  )

  const idsToReplace = await getReplacedLocationIds(namaBidang, categoriesToReplace)

  const { error } = await supabase
    .from('lokasi_kegiatan')
    .insert(records)

  if (error) {
    throw new Error(`Gagal menyimpan data ke Supabase: ${error.message}`)
  }

  await deleteLocationsByIds(idsToReplace)

  return { namaBidang, jumlahDataDiimpor: records.length }
}
