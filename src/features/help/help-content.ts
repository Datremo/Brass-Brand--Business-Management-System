/** "How to use" guide. Each topic is written once in English and once in everyday Marathi. */
export type Lang = 'mr' | 'en';
type Text = Record<Lang, string>;

export interface HelpTopic {
  id: string;
  icon: 'start' | 'gig' | 'rollcall' | 'money' | 'calc' | 'guest' | 'finish' | 'pay' | 'history' | 'website' | 'users';
  title: Text;
  /** paragraphs; a line starting with "• " renders as a bullet */
  body: Record<Lang, string[]>;
}

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'start',
    icon: 'start',
    title: { en: 'Getting started', mr: 'सुरुवात कशी करायची' },
    body: {
      en: [
        'Sign in with the email the band owner added for you. First time? Tap “First time? Set up your password” and type the 6-digit code from your email. Forgot it? Tap “Forgot password?”, type the code and a new password. Keep “Remember me” ticked on your own phone.',
        '• Team tab → “Add musician”: add each player once with name, instrument and register number (Sr. No.).',
        '• Settings → Instruments: add a new instrument with its Marathi and English name. Tap an instrument to hide it.',
        '• Settings → Band & pay rules: rounding and when your season starts. बँड 1 and बँड 2 are always included.',
        '• Settings → Approved personnel: add more admins. Everyone who signs in has the same rights.',
        'To sign out: ☰ menu → Sign out (on a computer it is at the bottom of the left menu).',
      ],
      mr: [
        'बँड मालकाने तुमचा जो ईमेल जोडला आहे त्याने साइन इन करा. पहिल्यांदा? “पहिल्यांदा? तुमचा पासवर्ड तयार करा” दाबा आणि ईमेलमधला 6 अंकी कोड टाका. पासवर्ड विसरलात? “पासवर्ड विसरलात?” दाबा, कोड आणि नवीन पासवर्ड टाका. स्वतःच्या फोनवर “मला लक्षात ठेवा” चालू ठेवा.',
        '• टीम → “वादक जोडा”: प्रत्येक वादक एकदाच जोडा — नाव, वाद्य आणि रजिस्टर नंबर (अ.क्र.).',
        '• सेटिंग्ज → वाद्ये: नवीन वाद्य मराठी व इंग्रजी नावासह जोडा. लपवायचे असल्यास वाद्यावर टॅप करा.',
        '• सेटिंग्ज → बँड व वाटपाचे नियम: पूर्णांक आणि सीझन कधी सुरू होतो. बँड 1 व बँड 2 नेहमी धरले जातात.',
        '• सेटिंग्ज → मंजूर व्यक्ती: आणखी ॲडमिन जोडा. सगळ्यांना सारखेच अधिकार.',
        'लॉग आउट: ☰ मेनू → साइन आउट (कॉम्प्युटरवर डाव्या मेनूच्या खाली).',
      ],
    },
  },
  {
    id: 'gig',
    icon: 'gig',
    title: { en: 'Creating an order', mr: 'नवीन कार्यक्रम (सुपारी)' },
    body: {
      en: [
        'Tap “+ New order”. Pick the date, the route (from → to) and the programs (साखरपुडा, हळद, जोगवा…).',
        'Programs are for the record only: they show what the band played. Pay is decided by each musician’s attendance %.',
        'Your whole team is added to the lineup automatically. Remove anyone who is not coming, or add guests.',
      ],
      mr: [
        '“+ नवीन कार्यक्रम” दाबा. तारीख, रूट (कुठून → कुठे) आणि कार्यक्रम प्रकार (साखरपुडा, हळद, जोगवा…) निवडा.',
        'कार्यक्रम प्रकार फक्त नोंदीसाठी: बँडने काय वाजवले ते दिसते. मानधन प्रत्येक वादकाच्या हजेरी % नुसार ठरते.',
        'तुमची पूर्ण टीम आपोआप यादीत येते. जो येणार नाही त्याला काढा, किंवा पाहुणे वादक जोडा.',
      ],
    },
  },
  {
    id: 'rollcall',
    icon: 'rollcall',
    title: { en: 'Roll call (attendance)', mr: 'हजेरी घेणे' },
    body: {
      en: [
        'Tap 0, 25, 50, 75 or 100 next to each musician. It saves instantly, even without internet.',
        '• “All 100%” at the top (or beside an instrument) sets everyone not yet marked to 100%. Undo is on the message that appears.',
        '• Someone left early or didn’t come? Give them the % they played (0 if absent), then ⋮ → “Assign replacement” and give the new musician their own %.',
        '• Not coming at all and not marked yet? ⋮ → “Remove from lineup”.',
      ],
      mr: [
        'प्रत्येक वादकासमोर 0, 25, 50, 75 किंवा 100 दाबा. लगेच सेव्ह होते, इंटरनेट नसले तरी.',
        '• वरचे (किंवा वाद्यासमोरचे) “सर्व 100%” बाकी सगळ्यांना 100% देते. चुकले तर येणाऱ्या संदेशात “मागे घ्या”.',
        '• कोणी लवकर गेला किंवा आला नाही? त्याने वाजवलेली % द्या (आला नाही तर 0), मग ⋮ → “बदली वादक द्या” आणि नवीन वादकाची % वेगळी द्या.',
        '• अजिबात येणार नाही आणि नोंद केली नाही? ⋮ → “यादीतून काढा”.',
      ],
    },
  },
  {
    id: 'money',
    icon: 'money',
    title: { en: 'Money box', mr: 'पैशांचा हिशोब' },
    body: {
      en: [
        'Open “Money box” on the order and enter:',
        '• Total call (टोटल कॉल) — what the party paid for the booking.',
        '• Tips & other (बक्षीस व इतर) — anything extra received.',
        '• Bus fare and other expenses — these are deducted before sharing.',
        'Money in − total deductions = net amount to share (वाटायची रक्कम).',
        'Under “What’s included” you choose rounding to ₹10 or ₹1. बँड 1 and बँड 2 are always included.',
      ],
      mr: [
        'कार्यक्रमात “पैशांचा हिशोब” उघडा आणि भरा:',
        '• टोटल कॉल — सुपारीचे ठरलेले पैसे.',
        '• बक्षीस व इतर — वरून मिळालेले पैसे.',
        '• बस भाडे व इतर खर्च — हे वाटपाआधी वजा होतात.',
        'आलेले पैसे − एकूण खर्च = वाटायची रक्कम.',
        '“वाटपात काय धरायचे” मध्ये ₹10 की ₹1 पर्यंत पूर्णांक ते ठरवा. बँड 1 व बँड 2 नेहमी धरले जातात.',
      ],
    },
  },
  {
    id: 'calc',
    icon: 'calc',
    title: { en: 'How payouts are calculated', mr: 'वाटप कसे मोजले जाते' },
    body: {
      en: [
        'Everyone is paid by shares. One musician at 100% attendance = 1 share. 75% = three quarters, 50% = half, 25% = a quarter, 0% = nothing.',
        'बँड 1 and बँड 2 (rows 30 and 31) always get one full share each, exactly what a musician at 100% gets.',
        'One share = net amount ÷ (all musicians’ shares + 2), rounded down to ₹10 (or ₹1). Each musician gets one share × their attendance, rounded down.',
        'Whatever is left after rounding goes to the बँड फंड, so the total always matches to the rupee: musicians + बँड 1 + बँड 2 + बँड फंड + expenses = money in.',
        'The worked example below shows every step with real numbers. On every order, Money box → “How this is calculated” shows the same steps for that order.',
      ],
      mr: [
        'सगळ्यांना हिश्श्याने पैसे मिळतात. 100% हजर वादक = 1 हिस्सा. 75% = पाऊण, 50% = अर्धा, 25% = पाव, 0% = काही नाही.',
        'बँड 1 व बँड 2 (ओळ 30 व 31) यांना नेहमी प्रत्येकी एक पूर्ण हिस्सा, 100% वादकाइतका.',
        'एक हिस्सा = वाटायची रक्कम ÷ (सर्व वादकांचे हिस्से + 2), ₹10 (किंवा ₹1) पर्यंत खाली पूर्णांक. प्रत्येक वादकाला एक हिस्सा × त्याची हजेरी.',
        'पूर्णांकानंतर उरलेले पैसे बँड फंडात जातात, म्हणून हिशोब रुपयाला रुपया जुळतो: वादक + बँड 1 + बँड 2 + बँड फंड + खर्च = आलेले पैसे.',
        'खालील उदाहरणात प्रत्येक पायरी खऱ्या आकड्यांसह आहे. प्रत्येक कार्यक्रमात पैशांचा हिशोब → “हे कसे मोजले” मध्ये त्या कार्यक्रमाचा हिशोब दिसतो.',
      ],
    },
  },
  {
    id: 'manual',
    icon: 'money',
    title: { en: 'Typing the amounts yourself', mr: 'रकमा स्वतः भरणे' },
    body: {
      en: [
        'On the order, under “How amounts are set”, switch from Calculated to Manual. Every musician, बँड 1, बँड 2 and बँड फंड then has an amount box.',
        '• Boxes start with the calculated amount. Type over the ones you want to change. Clear a box to get the calculated amount back.',
        '• Money still left over? The app tells you how much, and one button puts it in the बँड फंड. You can also finalize with the difference after confirming two messages.',
        '• The amounts can never be more than income minus deductions. Lower them, or correct the money box.',
        '• Paying only part? In Settle all, type a smaller amount beside the musician. The rest stays due.',
      ],
      mr: [
        'कार्यक्रमात “रकमा कशा ठरवायच्या” मध्ये “हाताने” निवडा. मग प्रत्येक वादक, बँड 1, बँड 2 आणि बँड फंड यांच्यासमोर रकमेचा बॉक्स येतो.',
        '• बॉक्समध्ये आधी आपोआप निघालेली रक्कम असते. बदलायची असेल तिथे नवीन रक्कम भरा. बॉक्स रिकामा केला की आपोआपची रक्कम परत येते.',
        '• पैसे उरले? किती उरले ते ॲप सांगते, आणि एका बटणाने ते बँड फंडात जातात. दोन संदेशांना होकार देऊन फरकासह अंतिमही करता येते.',
        '• एकूण रक्कम उत्पन्न वजा खर्चापेक्षा जास्त होऊ शकत नाही. रकमा कमी करा किंवा पैशांचा हिशोब दुरुस्त करा.',
        '• थोडेच पैसे देत आहात? “सर्वांना पैसे द्या” मध्ये वादकासमोर कमी रक्कम भरा. उरलेली रक्कम बाकी राहते.',
      ],
    },
  },
  {
    id: 'guest',
    icon: 'guest',
    title: { en: 'Guests and replacements', mr: 'पाहुणे व बदली वादक' },
    body: {
      en: [
        '• Guest: a musician from outside the team for one order. Add from the lineup → “Add guest”. They are paid by their attendance % like everyone else.',
        '• Replacement: ⋮ on a musician → “Assign replacement”. Both keep their own %, so each is paid for what they played.',
      ],
      mr: [
        '• पाहुणा: एका कार्यक्रमासाठी बाहेरचा वादक. यादी → “पाहुणा जोडा”. इतरांप्रमाणेच हजेरी % नुसार पैसे.',
        '• बदली: वादकासमोर ⋮ → “बदली वादक द्या”. दोघांची % वेगळी, म्हणून प्रत्येकाला त्याने वाजवले तितके.',
      ],
    },
  },
  {
    id: 'finish',
    icon: 'finish',
    title: { en: 'Finalize, share and reopen', mr: 'अंतिम करा, शेअर करा, पुन्हा उघडा' },
    body: {
      en: [
        'When roll call and the money box are done, tap “Review & finalize”. The order locks and every musician’s amount is added to their balance.',
        'Share sheet: send the A4 register as an image or PDF, or the summary as WhatsApp text. Settings → Shared sheet chooses which parts print in Marathi or English.',
        'Made a mistake? Tap “Reopen order”, give a reason, fix it and finalize again. The old amounts are reversed automatically — nothing is counted twice.',
      ],
      mr: [
        'हजेरी आणि हिशोब पूर्ण झाल्यावर “तपासा व अंतिम करा” दाबा. कार्यक्रम लॉक होतो आणि प्रत्येक वादकाची रक्कम त्याच्या खात्यात जमा होते.',
        'पत्रक शेअर: A4 रजिस्टर फोटो किंवा PDF म्हणून, किंवा हिशोब WhatsApp मेसेजने पाठवा. सेटिंग्ज → शेअर होणारे पत्रक मध्ये कोणता भाग मराठीत/इंग्रजीत छापायचा ते ठरवा.',
        'चूक झाली? “पुन्हा उघडा” दाबा, कारण लिहा, दुरुस्त करा आणि पुन्हा अंतिम करा. जुनी रक्कम आपोआप उलट होते — काहीही दोनदा धरले जात नाही.',
      ],
    },
  },
  {
    id: 'pay',
    icon: 'pay',
    title: { en: 'Paying musicians and advances', mr: 'पैसे देणे आणि उचल' },
    body: {
      en: [
        '• Settle all: on a finalized order, one tap pays everyone what they are owed for that order. Untick anyone you are not paying now.',
        '• If someone took an advance (उचल), Settle all keeps it back automatically.',
        '• Team → a musician → log a payout, give an advance or record a repayment one by one.',
        'Balance: green “Band owes” means you still have to pay them; orange “Owes band” means they took more than they earned.',
      ],
      mr: [
        '• सर्वांना पैसे द्या: अंतिम कार्यक्रमावर एका टॅपमध्ये सगळ्यांना त्या कार्यक्रमाचे देणे द्या. आता ज्यांना देत नाही त्यांची खूण काढा.',
        '• कोणी उचल घेतली असेल तर ती आपोआप वजा होते.',
        '• टीम → वादक → एकेक करून पैसे दिले, उचल दिली किंवा उचल परत आली ते नोंदवा.',
        'शिल्लक: हिरवे “बँडकडून येणे” म्हणजे त्याला अजून पैसे द्यायचे; नारंगी “बँडला देणे” म्हणजे त्याने कमावलेल्यापेक्षा जास्त घेतले.',
      ],
    },
  },
  {
    id: 'history',
    icon: 'history',
    title: { en: 'Attendance history, stats and seasons', mr: 'हजेरी इतिहास, आकडेवारी व सीझन' },
    body: {
      en: [
        'Attendance tab: every order’s roll call by date, or each musician’s record. Choose Day, Month, Season, Dates (a custom range) or All. Tap the date in the middle to jump to any date.',
        'A season is 12 months starting on the 1st of the month set in Settings → Band & pay rules (November by default). Example: season 2026–27 = 1 Nov 2026 to 31 Oct 2027.',
        'Stats tab: total earned, expenses, band fund, paid and still payable for any period.',
      ],
      mr: [
        'हजेरी टॅब: प्रत्येक कार्यक्रमाची हजेरी तारखेनुसार, किंवा प्रत्येक वादकाचा रेकॉर्ड. दिवस, महिना, सीझन, तारखा (हवा तो कालावधी) किंवा सर्व निवडा. मधल्या तारखेवर टॅप करून कोणत्याही तारखेवर जा.',
        'सीझन म्हणजे सेटिंग्ज → बँड व वाटपाचे नियम मध्ये निवडलेल्या महिन्याच्या 1 तारखेपासून 12 महिने (मूळ: नोव्हेंबर). उदा. सीझन 2026–27 = 1 नोव्हें 2026 ते 31 ऑक्टो 2027.',
        'आकडेवारी टॅब: कोणत्याही कालावधीचे एकूण उत्पन्न, खर्च, बँड फंड, दिलेले आणि अजून देणे.',
      ],
    },
  },
  {
    id: 'website',
    icon: 'website',
    title: { en: 'Band website and QR code', mr: 'बँडची वेबसाइट व QR कोड' },
    body: {
      en: [
        'The band has its own public page. Customers scan the QR code with their phone camera and see it in the browser. They need no app and no sign-in.',
        '• Open Website & QR (☰ menu on a phone, left menu on a computer). Type the booking phone number and a few lines about the band, then Save.',
        '• Tap Preview to see the page, then switch “Website is on”.',
        '• “Share” sends the QR picture on WhatsApp. “Save image” keeps it on your phone, ready to print on cards, banners and the band’s vehicle.',
        'You can change the words any time; the printed code stays the same. Orders, money, attendance and musicians’ phone numbers are never on the page.',
      ],
      mr: [
        'बँडचे स्वतःचे पान सर्वांसाठी आहे. ग्राहक फोनच्या कॅमेऱ्याने QR कोड स्कॅन करतात आणि ब्राउझरमध्ये पान पाहतात. ॲप किंवा साइन-इन लागत नाही.',
        '• वेबसाइट व QR उघडा (फोनवर ☰ मेनू, कॉम्प्युटरवर डावा मेनू). बुकिंगचा फोन नंबर आणि बँडबद्दल थोडी माहिती लिहा, मग सेव्ह करा.',
        '• “नमुना पाहा” दाबून पान पाहा, मग “वेबसाइट सुरू” चालू करा.',
        '• “शेअर करा” दाबल्यावर QR चित्र WhatsApp वर पाठवता येते. “चित्र सेव्ह करा” दाबल्यावर ते फोनवर राहते; कार्ड, बॅनर व गाडीवर छापता येते.',
        'माहिती कधीही बदलता येते; छापलेला कोड तोच राहतो. कार्यक्रम, पैसे, हजेरी आणि वादकांचे फोन नंबर पानावर कधीच दिसत नाहीत.',
      ],
    },
  },
  {
    id: 'users',
    icon: 'users',
    title: { en: 'Users, offline and sync', mr: 'वापरकर्ते, ऑफलाइन व सिंक' },
    body: {
      en: [
        'Every account is an Admin. Add someone’s email in Settings → Approved personnel, then they create their password on the sign-in screen. You cannot remove yourself or the last admin.',
        'The app works without internet. Changes wait on the phone and sync when you are back online (see the cloud badge at the top). Finalizing needs internet.',
        'Nothing is ever deleted: orders are cancelled or archived, and money entries are reversed, so the history always adds up.',
      ],
      mr: [
        'प्रत्येक खाते ॲडमिन आहे. सेटिंग्ज → मंजूर व्यक्ती मध्ये ईमेल जोडा, मग ती व्यक्ती साइन-इन स्क्रीनवर पासवर्ड तयार करेल. स्वतःला किंवा शेवटच्या ॲडमिनला काढता येत नाही.',
        'ॲप इंटरनेटशिवाय चालते. बदल फोनवर थांबतात आणि नेट आल्यावर सिंक होतात (वरचा क्लाउड बॅज पाहा). अंतिम करण्यासाठी नेट लागते.',
        'काहीही कायमचे डिलीट होत नाही: कार्यक्रम रद्द होतात, वादक बाजूला ठेवले जातात, पैशांच्या नोंदी उलट केल्या जातात — म्हणून हिशोब नेहमी जुळतो.',
      ],
    },
  },
];
