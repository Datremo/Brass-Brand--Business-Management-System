/**
 * Reference data from the paper register (Attandance_2) of कोळी राजा ब्रास बँड.
 * Sr. No. 1–29 are the core musicians; rows 30–31 on paper are the two बँड shares.
 */

export type InstrumentCode = 'clarinet' | 'saxophone' | 'trumpet' | 'rhythm';

export const DEFAULT_INSTRUMENTS: { code: InstrumentCode; name_mr: string; name_en: string; color: string; sort_order: number }[] = [
  { code: 'clarinet', name_mr: 'क्लॅरिनेट', name_en: 'Clarinet', color: 'clarinet', sort_order: 1 },
  { code: 'saxophone', name_mr: 'सॅक्सोफोन', name_en: 'Saxophone', color: 'saxophone', sort_order: 2 },
  { code: 'trumpet', name_mr: 'ट्रम्पेट', name_en: 'Trumpet', color: 'trumpet', sort_order: 3 },
  { code: 'rhythm', name_mr: 'रिदम', name_en: 'Rhythm', color: 'rhythm', sort_order: 4 },
];

export const KOLI_RAJA_ROSTER: { sr: number; instrument: InstrumentCode; name_mr: string; name_en: string; nickname?: string }[] = [
  { sr: 1, instrument: 'clarinet', name_mr: 'निखिल कोळी', name_en: 'Nikhil Koli' },
  { sr: 2, instrument: 'clarinet', name_mr: 'राहुल कोळी', name_en: 'Rahul Koli' },
  { sr: 3, instrument: 'clarinet', name_mr: 'जय कोळी', name_en: 'Jay Koli' },
  { sr: 4, instrument: 'saxophone', name_mr: 'प्रथमेश पांचाळ', name_en: 'Prathamesh Panchal' },
  { sr: 5, instrument: 'saxophone', name_mr: 'अमन थळी', name_en: 'Aman Thali' },
  { sr: 6, instrument: 'saxophone', name_mr: 'सागर कोळी', name_en: 'Sagar Koli' },
  { sr: 7, instrument: 'trumpet', name_mr: 'अमित कोळी', name_en: 'Amit Koli' },
  { sr: 8, instrument: 'trumpet', name_mr: 'अक्षय कोळी', name_en: 'Akshay Koli' },
  { sr: 9, instrument: 'trumpet', name_mr: 'मिथुन कोळी', name_en: 'Mithun Koli' },
  { sr: 10, instrument: 'trumpet', name_mr: 'नवनीत कोळी', name_en: 'Navneet Koli' },
  { sr: 11, instrument: 'trumpet', name_mr: 'पावन कोळी', name_en: 'Pavan Koli' },
  { sr: 12, instrument: 'trumpet', name_mr: 'विपुल कोळी', name_en: 'Vipul Koli' },
  { sr: 13, instrument: 'trumpet', name_mr: 'निरज (बंडया)', name_en: 'Niraj (Bandya)', nickname: 'बंडया' },
  { sr: 14, instrument: 'trumpet', name_mr: 'युवराज कोळी', name_en: 'Yuvraj Koli' },
  { sr: 15, instrument: 'rhythm', name_mr: 'सौरव कोळी', name_en: 'Saurav Koli' },
  { sr: 16, instrument: 'rhythm', name_mr: 'अजय कोळी', name_en: 'Ajay Koli' },
  { sr: 17, instrument: 'rhythm', name_mr: 'साहिल कोळी', name_en: 'Sahil Koli' },
  { sr: 18, instrument: 'rhythm', name_mr: 'साहिल शेवेकर', name_en: 'Sahil Shevekar' },
  { sr: 19, instrument: 'rhythm', name_mr: 'मंगेश कोळी', name_en: 'Mangesh Koli' },
  { sr: 20, instrument: 'rhythm', name_mr: 'भावेश शेवकर', name_en: 'Bhavesh Shevkar' },
  { sr: 21, instrument: 'rhythm', name_mr: 'प्रणय कोळी', name_en: 'Pranay Koli' },
  { sr: 22, instrument: 'rhythm', name_mr: 'निखिल ज कोळी', name_en: 'Nikhil J Koli' },
  { sr: 23, instrument: 'rhythm', name_mr: 'क्रिश कोळी', name_en: 'Krish Koli' },
  { sr: 24, instrument: 'rhythm', name_mr: 'पूर्वेश कोळी', name_en: 'Purvesh Koli' },
  { sr: 25, instrument: 'rhythm', name_mr: 'सुरज कोळी', name_en: 'Suraj Koli' },
  { sr: 26, instrument: 'rhythm', name_mr: 'अनिश कोळी', name_en: 'Anish Koli' },
  { sr: 27, instrument: 'rhythm', name_mr: 'करण कोळी', name_en: 'Karan Koli' },
  { sr: 28, instrument: 'rhythm', name_mr: 'रोनित शेवेकर', name_en: 'Ronit Shevekar' },
  { sr: 29, instrument: 'rhythm', name_mr: 'स्वराज कोळी', name_en: 'Swaraj Koli' },
];

export const DEFAULT_CEREMONIES: { label_mr: string; label_en: string }[] = [
  { label_mr: 'साखरपुडा', label_en: 'Engagement' },
  { label_mr: 'रिसेप्शन', label_en: 'Reception' },
  { label_mr: 'जोगवा', label_en: 'Jogwa' },
  { label_mr: 'मांडव', label_en: 'Mandav' },
  { label_mr: 'वरात काढून देणे / जोगवा व मांडव', label_en: 'Procession & rituals' },
  { label_mr: 'लग्न व वरात', label_en: 'Wedding & procession' },
  { label_mr: 'हळद', label_en: 'Haldi' },
];

export const SESSION_PRESETS: { label_mr: string; label_en: string }[] = [
  { label_mr: 'हळद', label_en: 'Haldi' },
  { label_mr: 'साखरपुडा', label_en: 'Engagement' },
  { label_mr: 'मांडव', label_en: 'Mandav' },
  { label_mr: 'जोगवा', label_en: 'Jogwa' },
  { label_mr: 'लग्न', label_en: 'Wedding' },
  { label_mr: 'वरात', label_en: 'Procession' },
  { label_mr: 'रिसेप्शन', label_en: 'Reception' },
];
