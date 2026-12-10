/** "How to use" guide. Each topic is written once in English and once in everyday Marathi. */
export type Lang = 'mr' | 'en';
type Text = Record<Lang, string>;

export interface HelpTopic {
  id: string;
  icon: 'start' | 'gig' | 'rollcall' | 'money' | 'calc' | 'guest' | 'finish' | 'pay' | 'history' | 'users';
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
        '• Settings → Band: band shares, rounding and when your season starts.',
        '• Settings → Approved personnel: add more admins. Everyone who signs in has the same rights.',
        'To sign out: ☰ menu → Sign out (on a computer it is at the bottom of the left menu).',
      ],
      mr: [
        'बँड मालकाने तुमचा जो ईमेल जोडला आहे त्याने साइन इन करा. पहिल्यांदा? “पहिल्यांदा? तुमचा पासवर्ड तयार करा” दाबा आणि ईमेलमधला 6 अंकी कोड टाका. पासवर्ड विसरलात? “पासवर्ड विसरलात?” दाबा, कोड आणि नवीन पासवर्ड टाका. स्वतःच्या फोनवर “मला लक्षात ठेवा” चालू ठेवा.',
        '• टीम → “वादक जोडा”: प्रत्येक वादक एकदाच जोडा — नाव, वाद्य आणि रजिस्टर नंबर (अ.क्र.).',
        '• सेटिंग्ज → वाद्ये: नवीन वाद्य मराठी व इंग्रजी नावासह जोडा. लपवायचे असल्यास वाद्यावर टॅप करा.',
        '• सेटिंग्ज → बँड: बँडचे हिस्से, पूर्णांक आणि सीझन कधी सुरू होतो.',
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
        'Tap “+ New order”. Pick the date, the route (from → to), the ceremonies (wedding, haldi…) and the sessions you will play.',
        'Sessions are the parts of the day — procession, wedding, reception. Attendance is marked per session, so a musician who plays 2 of 4 sessions gets 50%.',
        'Your whole team is added to the lineup automatically. Remove anyone who is not coming, or add guests.',
      ],
      mr: [
        '“+ नवीन कार्यक्रम” दाबा. तारीख, रूट (कुठून → कुठे), विधी (लग्न, हळद…) आणि किती सत्रे वाजवायची ते निवडा.',
        'सत्र म्हणजे दिवसाचे भाग — वरात, लग्न, रिसेप्शन. हजेरी प्रत्येक सत्राची घेतली जाते; 4 पैकी 2 सत्रे वाजवली तर 50% हजेरी.',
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
        'Pick a session tab, then tap Present or Absent for each musician. It saves instantly, even without internet.',
        '• Someone dropped out? Tap their row → Cancel (this session, from now on, or the whole order) → assign a replacement.',
        '• Cancelled by mistake or they came back? Tap the row → “Re-add to this order”, then mark attendance again.',
        '• Not using sessions? Switch to “Direct %” and type each person’s attendance directly.',
      ],
      mr: [
        'सत्राचा टॅब निवडा, मग प्रत्येक वादकासाठी हजर किंवा गैरहजर दाबा. लगेच सेव्ह होते, इंटरनेट नसले तरी.',
        '• कोणी आला नाही? त्याच्या ओळीवर टॅप → रद्द (हे सत्र, इथून पुढे, किंवा पूर्ण कार्यक्रम) → बदली वादक द्या.',
        '• चुकून रद्द केला किंवा तो परत आला? ओळीवर टॅप → “पुन्हा कार्यक्रमात घ्या”, मग हजेरी पुन्हा भरा.',
        '• सत्रे वापरत नाही? “थेट %” निवडा आणि प्रत्येकाची हजेरी थेट टाका.',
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
        'Under “What’s included” you choose per order: how many band shares (or none), rounding to ₹10 or ₹1, and what happens to time not played.',
      ],
      mr: [
        'कार्यक्रमात “पैशांचा हिशोब” उघडा आणि भरा:',
        '• टोटल कॉल — सुपारीचे ठरलेले पैसे.',
        '• बक्षीस व इतर — वरून मिळालेले पैसे.',
        '• बस भाडे व इतर खर्च — हे वाटपाआधी वजा होतात.',
        'आलेले पैसे − एकूण खर्च = वाटायची रक्कम.',
        '“वाटपात काय धरायचे” मध्ये प्रत्येक कार्यक्रमासाठी ठरवा: बँडचे किती हिस्से (किंवा नाही), ₹10 की ₹1 पर्यंत पूर्णांक, आणि न वाजवलेल्या वेळेचे काय.',
      ],
    },
  },
  {
    id: 'calc',
    icon: 'calc',
    title: { en: 'How payouts are calculated', mr: 'वाटप कसे मोजले जाते' },
    body: {
      en: [
        'Everyone is paid by shares. One musician at 100% attendance = 1 share. 50% = half a share. Each band share counts like one more musician at 100%.',
        'One share = net amount ÷ total shares, rounded down. Each musician gets one share × their attendance, rounded down to ₹10 (or ₹1).',
        'Whatever is left after rounding goes to the band fund, so the total always matches to the rupee: musicians + band fund + expenses = money in.',
        'Guests on a flat fee and any locked amounts are paid first; the rest is shared.',
        '“Pool split” shares all the money among those who played. “Fixed per head” keeps each seat’s value fixed, so time not played goes to the band fund.',
        'The worked example below shows every step with real numbers. On every order, Money box → “How this is calculated” shows the same steps for that order.',
      ],
      mr: [
        'सगळ्यांना हिश्श्याने पैसे मिळतात. 100% हजर वादक = 1 हिस्सा. 50% = अर्धा हिस्सा. बँडचा प्रत्येक हिस्सा म्हणजे आणखी एक 100% हजर वादक.',
        'एक हिस्सा = वाटायची रक्कम ÷ एकूण हिस्से, खाली पूर्णांक. प्रत्येक वादकाला एक हिस्सा × त्याची हजेरी, ₹10 (किंवा ₹1) पर्यंत खाली पूर्णांक.',
        'पूर्णांकानंतर उरलेले पैसे बँड फंडात जातात, म्हणून हिशोब रुपयाला रुपया जुळतो: वादक + बँड फंड + खर्च = आलेले पैसे.',
        'ठरलेल्या रकमेवरचे पाहुणे आणि पक्की केलेली रक्कम आधी दिली जाते; उरलेली वाटली जाते.',
        '“पूर्ण वाटप” मध्ये सगळी रक्कम वाजवणाऱ्यांत वाटली जाते. “ठरलेला दर” मध्ये प्रत्येक जागेचा दर ठरलेला, न वाजवलेल्या वेळेचे पैसे बँड फंडात.',
        'खालील उदाहरणात प्रत्येक पायरी खऱ्या आकड्यांसह आहे. प्रत्येक कार्यक्रमात पैशांचा हिशोब → “हे कसे मोजले” मध्ये त्या कार्यक्रमाचा हिशोब दिसतो.',
      ],
    },
  },
  {
    id: 'guest',
    icon: 'guest',
    title: { en: 'Guests, flat fees and locked amounts', mr: 'पाहुणे, ठरलेली रक्कम, पक्की रक्कम' },
    body: {
      en: [
        '• Guest: a musician from outside the team for one order. Add from the lineup → “Add guest”.',
        '• Flat fee: pay someone a fixed amount instead of a share (row → “Pay a flat fee”).',
        '• Lock amount: fix one person’s payout to an exact figure; everyone else is recalculated around it.',
      ],
      mr: [
        '• पाहुणा: एका कार्यक्रमासाठी बाहेरचा वादक. यादी → “पाहुणा जोडा”.',
        '• ठरलेली रक्कम: हिश्श्याऐवजी ठरावीक पैसे द्या (ओळ → “ठरलेली रक्कम द्या”).',
        '• रक्कम पक्की करा: एखाद्याचे पैसे नक्की आकड्यावर ठेवा; बाकीच्यांचा हिशोब त्याप्रमाणे होतो.',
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
        'Share sheet: send the A4 register as an image or PDF, or the summary as WhatsApp text. Settings → Sheet chooses which parts print in Marathi or English.',
        'Made a mistake? Tap “Reopen order”, give a reason, fix it and finalize again. The old amounts are reversed automatically — nothing is counted twice.',
      ],
      mr: [
        'हजेरी आणि हिशोब पूर्ण झाल्यावर “तपासा व अंतिम करा” दाबा. कार्यक्रम लॉक होतो आणि प्रत्येक वादकाची रक्कम त्याच्या खात्यात जमा होते.',
        'पत्रक शेअर: A4 रजिस्टर फोटो किंवा PDF म्हणून, किंवा हिशोब WhatsApp मेसेजने पाठवा. सेटिंग्ज → पत्रक मध्ये कोणता भाग मराठीत/इंग्रजीत छापायचा ते ठरवा.',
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
        'A season is 12 months starting on the 1st of the month set in Settings → Band (November by default). Example: season 2026–27 = 1 Nov 2026 to 31 Oct 2027.',
        'Stats tab: total earned, expenses, band fund, paid and still payable for any period.',
      ],
      mr: [
        'हजेरी टॅब: प्रत्येक कार्यक्रमाची हजेरी तारखेनुसार, किंवा प्रत्येक वादकाचा रेकॉर्ड. दिवस, महिना, सीझन, तारखा (हवा तो कालावधी) किंवा सर्व निवडा. मधल्या तारखेवर टॅप करून कोणत्याही तारखेवर जा.',
        'सीझन म्हणजे सेटिंग्ज → बँड मध्ये निवडलेल्या महिन्याच्या 1 तारखेपासून 12 महिने (मूळ: नोव्हेंबर). उदा. सीझन 2026–27 = 1 नोव्हें 2026 ते 31 ऑक्टो 2027.',
        'आकडेवारी टॅब: कोणत्याही कालावधीचे एकूण उत्पन्न, खर्च, बँड फंड, दिलेले आणि अजून देणे.',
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
