// 4.18.0: Help — a searchable how-to guide for the committee, the accountant, the Website administrator and staff,
// in English, Marathi and Hindi. Nothing leaves the website: the search runs in the browser. Questions the guide does
// not answer can be sent to the Website administrator, whose answers are then found by the same search (helpAsks).
//
// An article: { id, tab, need: [permissions, any of them; empty = everyone], kw: extra search words (any language),
//   en | mr | hi: { t: title, s: [steps], n: note } }. Button names stay in English: the website shows them in English.
import { esc } from './data.js';
import { HELP } from './help.js';

export const LANGS = { en: 'English', mr: 'मराठी', hi: 'हिंदी' };

export const ARTICLES = [
  {
    id: 'receipt', tab: 'payments', need: ['recordPayments'], kw: 'receipt payment received money collection maintenance paid pavti पावती रसीद जमा भरणा',
    en: { t: 'Record a payment received and make the receipt', s: ['Open Payments.', 'In the form, choose the Unit, then the Payment date, Amount, Mode and the UTR / cheque / ref. no.', 'Press “Save payment and create receipt”.', 'The unit’s account changes at once; the receipt can be printed or sent from the Receipt register.'], n: 'Cash is not taken: the receipt says that amounts count only when received in the Society’s bank account.' },
    mr: { t: 'मिळालेली रक्कम नोंदवा आणि पावती तयार करा', s: ['“Payments” उघडा.', 'फॉर्ममध्ये “Unit” निवडा, मग तारीख, रक्कम, “Mode” आणि UTR / चेक / संदर्भ क्रमांक भरा.', '“Save payment and create receipt” दाबा.', 'युनिटचे खाते लगेच बदलते; पावती “Receipt register” मधून छापता किंवा पाठवता येते.'], n: 'रोख रक्कम घेतली जात नाही: सोसायटीच्या बँक खात्यात जमा झाल्यावरच रक्कम ग्राह्य धरली जाते.' },
    hi: { t: 'मिली हुई राशि दर्ज करें और रसीद बनाएँ', s: ['“Payments” खोलें.', 'फ़ॉर्म में “Unit” चुनें, फिर तारीख, राशि, “Mode” और UTR / चेक / संदर्भ नंबर भरें.', '“Save payment and create receipt” दबाएँ.', 'यूनिट का खाता तुरंत बदल जाता है; रसीद “Receipt register” से छापी या भेजी जा सकती है.'], n: 'नकद नहीं लिया जाता: राशि सोसायटी के बैंक खाते में आने पर ही मानी जाती है.' }
  },
  {
    id: 'verify', tab: 'payments', need: ['recordPayments'], kw: 'reported member paid verify check claim online payment सदस्य कळवले सत्यापित',
    en: { t: 'Verify a payment a member reported', s: ['Open Payments → “Payments reported by members”.', 'Open the payment and find the same amount and date in the Society’s bank statement (or the Bank book).', 'Tick “I have found this amount in the Society’s bank statement”.', 'Press “Verify and make the receipt”. If it is not in the bank, do not verify it.'] },
    mr: { t: 'सदस्याने कळवलेली रक्कम तपासा', s: ['“Payments” → “Payments reported by members” उघडा.', 'ती रक्कम उघडा आणि तीच रक्कम व तारीख सोसायटीच्या बँक स्टेटमेंटमध्ये (किंवा “Bank book” मध्ये) शोधा.', '“I have found this amount in the Society’s bank statement” वर खूण करा.', '“Verify and make the receipt” दाबा. बँकेत जमा नसेल तर सत्यापित करू नका.'] },
    hi: { t: 'सदस्य द्वारा बताई गई राशि जाँचें', s: ['“Payments” → “Payments reported by members” खोलें.', 'वह भुगतान खोलें और वही राशि व तारीख सोसायटी के बैंक स्टेटमेंट (या “Bank book”) में खोजें.', '“I have found this amount in the Society’s bank statement” पर निशान लगाएँ.', '“Verify and make the receipt” दबाएँ. बैंक में न हो तो सत्यापित न करें.'] }
  },
  {
    id: 'dupreceipts', tab: 'payments', need: ['recordPayments', 'view'], kw: 'duplicate double entry twice same payment receipt two staff cancel दुहेरी दोनदा डुप्लिकेट दो बार',
    en: { t: 'Duplicate receipts: how they are stopped and found', s: ['A UTR / transaction reference (or a cheque number for the unit) already on a receipt cannot be receipted again: the website says which receipt has it and who made it.', 'A second receipt of the same amount for the unit within 5 days asks for a reason; the reason goes into the activity log.', 'If the member already reported the payment, the receipt is made for that report and closes it.', 'Payments → “Check the receipts: duplicates, and not in the bank” lists older possible duplicates: press “Both are correct…” with the reason, or cancel the second receipt.', 'Receipts not found in the bank: match them in the Bank book, or find why (duplicate, bounced cheque, wrong date).'] },
    mr: { t: 'दुहेरी पावत्या: कशा थांबवल्या आणि शोधल्या जातात', s: ['पावतीवर आधीच असलेला UTR / संदर्भ क्रमांक (किंवा युनिटचा चेक क्रमांक) पुन्हा वापरता येत नाही: कोणत्या पावतीवर आणि कोणी केली ते दिसते.', 'त्याच युनिटची ५ दिवसांत त्याच रकमेची दुसरी पावती करताना कारण विचारले जाते; ते नोंदवहीत जाते.', 'सदस्याने आधीच रक्कम कळवली असल्यास पावती त्या नोंदीसाठी होते आणि ती बंद होते.', '“Payments” → “Check the receipts: duplicates, and not in the bank” मध्ये जुन्या संभाव्य दुहेरी पावत्या दिसतात: कारणासह “Both are correct…” दाबा किंवा दुसरी पावती रद्द करा.', 'बँकेत न सापडलेल्या पावत्या: “Bank book” मध्ये जुळवा, किंवा कारण शोधा (दुहेरी, चेक परत, चुकीची तारीख).'] },
    hi: { t: 'डुप्लिकेट रसीदें: कैसे रोकी और खोजी जाती हैं', s: ['रसीद पर पहले से मौजूद UTR / संदर्भ नंबर (या यूनिट का चेक नंबर) दोबारा नहीं लिया जा सकता: किस रसीद पर और किसने बनाई, यह दिखता है.', 'उसी यूनिट की 5 दिनों में उसी राशि की दूसरी रसीद पर कारण पूछा जाता है; वह गतिविधि लॉग में जाता है.', 'सदस्य ने भुगतान पहले ही बताया हो तो रसीद उसी के लिए बनती है और उसे बंद करती है.', '“Payments” → “Check the receipts: duplicates, and not in the bank” में पुरानी संभावित डुप्लिकेट दिखती हैं: कारण के साथ “Both are correct…” दबाएँ या दूसरी रसीद रद्द करें.', 'बैंक में न मिली रसीदें: “Bank book” में मिलाएँ, या कारण खोजें (डुप्लिकेट, चेक लौटा, गलत तारीख).'] }
  },
  {
    id: 'bankpdf', tab: 'payments', need: ['bankBook', 'view'], kw: 'bank statement pdf import idbi upload passbook बँक स्टेटमेंट बैंक विवरण',
    en: { t: 'Bring a bank statement (PDF) into the Bank book', s: ['Open Payments → “Bank book (from the bank’s SMS)”.', 'Press “Import a bank statement (PDF)…” and choose the statement from your computer (net-banking PDF). Give its password if it asks.', 'Check the preview: the account, the period, and that every balance follows from the one before.', 'Add the entries. Tick the box to also keep the PDF in Documents → Bank statements.'], n: 'A PDF uploaded only in Documents is just stored: it is not read into the accounts. Entries already in the Bank book are left out, so overlapping periods are fine.' },
    mr: { t: 'बँक स्टेटमेंट (PDF) “Bank book” मध्ये आणा', s: ['“Payments” → “Bank book (from the bank’s SMS)” उघडा.', '“Import a bank statement (PDF)…” दाबा आणि संगणकातील स्टेटमेंट निवडा. पासवर्ड विचारल्यास द्या.', 'पूर्वदृश्य तपासा: खाते, कालावधी आणि प्रत्येक शिल्लक आधीच्या शिलकीशी जुळते का.', 'नोंदी जोडा. PDF “Documents → Bank statements” मध्येही ठेवायची असल्यास खूण करा.'], n: 'फक्त “Documents” मध्ये अपलोड केलेली PDF साठवली जाते, खात्यात वाचली जात नाही. आधीच असलेल्या नोंदी पुन्हा जोडल्या जात नाहीत.' },
    hi: { t: 'बैंक स्टेटमेंट (PDF) “Bank book” में लाएँ', s: ['“Payments” → “Bank book (from the bank’s SMS)” खोलें.', '“Import a bank statement (PDF)…” दबाएँ और कंप्यूटर से स्टेटमेंट चुनें. पासवर्ड माँगे तो दें.', 'पूर्वावलोकन जाँचें: खाता, अवधि और हर बैलेंस पिछले बैलेंस से मेल खाता है या नहीं.', 'एंट्री जोड़ें. PDF को “Documents → Bank statements” में भी रखना हो तो निशान लगाएँ.'], n: 'केवल “Documents” में अपलोड की गई PDF सिर्फ़ रखी जाती है, खातों में पढ़ी नहीं जाती. पहले से मौजूद एंट्री दोबारा नहीं जुड़तीं.' }
  },
  {
    id: 'bankaccounts', tab: 'payments', need: ['bankBook', 'view', 'recordPayments'], kw: 'bank statement monthly yearly month by month opening closing balance receipt from bank voucher from bank bill attach unit suggestion online accounting बँक मासिक वार्षिक शिल्लक बैंक मासिक वार्षिक शेष',
    en: { t: 'Accounts from the bank statement: receipts, vouchers, month by month', s: ['Open Payments → “Bank book”. Choose the Year (FY) to see “Month by month”: opening, money in, money out, closing, entries not matched and bills to attach. Click a month to see its entries; “Print” or “Download CSV” for the auditor.', 'A credit with no receipt shows “Receipt for A 101”: the unit that paid from the same name before, whose number is in the narration, or whose owner’s name is in it. Press it, check the unit and save: the receipt is made and linked.', 'If no unit is suggested, press “Receipt…” and choose the unit.', 'A debit shows “Expense: <head>” like the last payment to the same name (or “Expense…”). Press it, check the head, add the bill photo and save: it goes for approval and is linked to the bank entry.', 'No bill at hand? Tick “The bill will be attached later”: it is listed in “Bills to attach”, where “Attach the bill…” adds it to the voucher.', 'Bank charges, interest, FD transfers: “Other…” with a short note.'] },
    mr: { t: 'बँक स्टेटमेंटवरून हिशोब: पावत्या, व्हाउचर, महिन्यानुसार', s: ['“Payments” → “Bank book” उघडा. “Year” (आर्थिक वर्ष) निवडा: “Month by month” मध्ये सुरुवातीची शिल्लक, जमा, खर्च, अखेरची शिल्लक, न जुळलेल्या नोंदी आणि जोडायची बिले दिसतात. महिन्यावर क्लिक करा; लेखापरीक्षकासाठी “Print” किंवा “Download CSV”.', 'पावती नसलेल्या जमेवर “Receipt for A 101” दिसते: त्याच नावाने आधी भरलेले युनिट, नोंदीत लिहिलेला युनिट क्रमांक किंवा मालकाचे नाव. दाबा, युनिट तपासा आणि सेव्ह करा: पावती तयार होऊन जुळते.', 'युनिट सुचवले नसल्यास “Receipt…” दाबून युनिट निवडा.', 'खर्चाच्या नोंदीवर त्याच नावाला आधी दिलेल्या पैशांप्रमाणे “Expense: <head>” (किंवा “Expense…”) दिसते. दाबा, शीर्षक तपासा, बिलाचा फोटो जोडा आणि सेव्ह करा: मंजुरीसाठी जाते आणि बँक नोंदीशी जुळते.', 'बिल हाताशी नाही? “The bill will be attached later” वर खूण करा: ते “Bills to attach” मध्ये दिसते, तिथे “Attach the bill…” ने व्हाउचरला जोडा.', 'बँक शुल्क, व्याज, FD ट्रान्स्फर: “Other…” आणि छोटी नोंद.'] },
    hi: { t: 'बैंक स्टेटमेंट से हिसाब: रसीदें, वाउचर, महीने-दर-महीने', s: ['“Payments” → “Bank book” खोलें. “Year” (वित्त वर्ष) चुनें: “Month by month” में शुरुआती शेष, जमा, निकासी, अंतिम शेष, न मिली एंट्री और जोड़ने वाले बिल दिखते हैं. महीने पर क्लिक करें; ऑडिटर के लिए “Print” या “Download CSV”.', 'बिना रसीद की जमा पर “Receipt for A 101” दिखता है: उसी नाम से पहले भुगतान करने वाला यूनिट, विवरण में लिखा यूनिट नंबर या मालिक का नाम. दबाएँ, यूनिट जाँचें और सेव करें: रसीद बनकर मिल जाती है.', 'यूनिट सुझाया न जाए तो “Receipt…” दबाकर यूनिट चुनें.', 'निकासी पर उसी नाम को पिछले भुगतान जैसा “Expense: <head>” (या “Expense…”) दिखता है. दबाएँ, मद जाँचें, बिल की फ़ोटो जोड़ें और सेव करें: मंज़ूरी के लिए जाता है और बैंक एंट्री से मिल जाता है.', 'बिल पास नहीं? “The bill will be attached later” पर निशान लगाएँ: यह “Bills to attach” में दिखता है, वहाँ “Attach the bill…” से वाउचर में जोड़ें.', 'बैंक शुल्क, ब्याज, FD ट्रांसफ़र: “Other…” और छोटी टिप्पणी.'] }
  },
  {
    id: 'banksms', tab: 'payments', need: ['bankBook'], kw: 'sms message bank debit credit paste एसएमएस संदेश',
    en: { t: 'Add the bank’s SMS to the Bank book', s: ['Copy one or many bank SMS from the phone.', 'Open Payments → “Bank book (from the bank’s SMS)” and paste them in “Bank SMS”.', 'Press “Read the SMS”, check the preview and add them. The same SMS pasted again is left out.'] },
    mr: { t: 'बँकेचे SMS “Bank book” मध्ये जोडा', s: ['फोनमधून एक किंवा अनेक बँक SMS कॉपी करा.', '“Payments” → “Bank book (from the bank’s SMS)” उघडा आणि “Bank SMS” मध्ये पेस्ट करा.', '“Read the SMS” दाबा, पूर्वदृश्य तपासा आणि जोडा. तोच SMS पुन्हा जोडला जात नाही.'] },
    hi: { t: 'बैंक के SMS “Bank book” में जोड़ें', s: ['फ़ोन से एक या कई बैंक SMS कॉपी करें.', '“Payments” → “Bank book (from the bank’s SMS)” खोलें और “Bank SMS” में पेस्ट करें.', '“Read the SMS” दबाएँ, पूर्वावलोकन जाँचें और जोड़ें. वही SMS दोबारा नहीं जुड़ता.'] }
  },
  {
    id: 'reconcile', tab: 'payments', need: ['bankBook', 'view'], kw: 'reconcile reconciliation brs match unmatched bank charges interest audit जुळवणी मिलान ताळमेळ',
    en: { t: 'Reconcile the bank with the receipts and expenses', s: ['Bring the bank entries in first (statement PDF or SMS).', 'In the Bank book, press “Link all ✓” to match entries whose cheque or reference number agrees.', 'Match the rest one by one: credits to receipts (or payments members reported), debits to expenses.', 'Bank charges, interest and transfers: use “Other…” with a short note.', 'Show only the entries not matched yet: a credit with no receipt is a payment not yet receipted (“Receipt for …”); a debit with no expense is a payment not yet recorded (“Expense…”). The “Month by month” table shows what is left in each month.'], n: 'Matching starts with the first receipt or expense kept in the website; older bank entries are for reference only. Matching does not change any unit’s account.' },
    mr: { t: 'बँक आणि पावत्या / खर्च यांची जुळवणी करा', s: ['आधी बँकेच्या नोंदी आणा (स्टेटमेंट PDF किंवा SMS).', '“Bank book” मध्ये “Link all ✓” दाबा: चेक / संदर्भ क्रमांक जुळणाऱ्या नोंदी जुळतात.', 'बाकीच्या एकेक जुळवा: जमा रक्कम पावत्यांशी (किंवा सदस्यांनी कळवलेल्या रकमांशी), खर्च रक्कम खर्चांशी.', 'बँक शुल्क, व्याज, ट्रान्स्फर: “Other…” वापरून छोटी नोंद लिहा.', 'फक्त न जुळलेल्या नोंदी दाखवा: पावती नसलेली जमा म्हणजे पावती बाकी; खर्च नोंद नसलेली रक्कम म्हणजे खर्च नोंदवायचा बाकी. ते तयार करून जुळवा.'], n: 'वेबसाइटमधील पहिल्या पावती / खर्चापासून जुळवणी सुरू होते; जुन्या नोंदी फक्त संदर्भासाठी. जुळवणीने कोणत्याही युनिटचे खाते बदलत नाही.' },
    hi: { t: 'बैंक और रसीदें / खर्च का मिलान करें', s: ['पहले बैंक की एंट्री लाएँ (स्टेटमेंट PDF या SMS).', '“Bank book” में “Link all ✓” दबाएँ: चेक / संदर्भ नंबर मिलने वाली एंट्री मिल जाती हैं.', 'बाकी एक-एक करके मिलाएँ: जमा को रसीदों से (या सदस्यों द्वारा बताए भुगतानों से), निकासी को खर्चों से.', 'बैंक शुल्क, ब्याज, ट्रांसफ़र: “Other…” से छोटी टिप्पणी लिखें.', 'केवल न मिली एंट्री दिखाएँ: बिना रसीद की जमा यानी रसीद बाकी; बिना खर्च की निकासी यानी खर्च दर्ज करना बाकी. उन्हें बनाकर मिलाएँ.'], n: 'मिलान वेबसाइट की पहली रसीद / खर्च से शुरू होता है; पुरानी एंट्री केवल संदर्भ के लिए. मिलान से किसी यूनिट का खाता नहीं बदलता.' }
  },
  {
    id: 'tally', tab: 'payments', need: ['view'], kw: 'tally xml export import compare ledger day book टॅली टैली',
    en: { t: 'Receipts to Tally, and compare with Tally', s: ['Open Payments → “Receipt register”.', 'Set the ledger names once in “Tally ledger names for the import file” and press “Save the ledger names”.', 'Press “For Tally (XML)” and import the file in Tally.', 'To check, export Tally’s Day Book (XML) for the same period and use “Compare with Tally…”: it lists receipts only on the website or only in Tally.', 'Reports → “Tally books” has the books for the year.'] },
    mr: { t: 'पावत्या Tally मध्ये, आणि Tally शी तुलना', s: ['“Payments” → “Receipt register” उघडा.', 'एकदाच “Tally ledger names for the import file” मध्ये लेजरची नावे भरा आणि “Save the ledger names” दाबा.', '“For Tally (XML)” दाबा आणि ती फाइल Tally मध्ये इम्पोर्ट करा.', 'तपासण्यासाठी त्याच कालावधीचे Tally “Day Book” (XML) एक्स्पोर्ट करा आणि “Compare with Tally…” वापरा: फक्त वेबसाइटवर किंवा फक्त Tally मध्ये असलेल्या पावत्या दिसतात.', '“Reports” → “Tally books” मध्ये वर्षाची पुस्तके आहेत.'] },
    hi: { t: 'रसीदें Tally में, और Tally से तुलना', s: ['“Payments” → “Receipt register” खोलें.', 'एक बार “Tally ledger names for the import file” में लेजर नाम भरें और “Save the ledger names” दबाएँ.', '“For Tally (XML)” दबाएँ और फ़ाइल Tally में इम्पोर्ट करें.', 'जाँच के लिए उसी अवधि का Tally “Day Book” (XML) एक्सपोर्ट करें और “Compare with Tally…” चलाएँ: केवल वेबसाइट पर या केवल Tally में मौजूद रसीदें दिखती हैं.', '“Reports” → “Tally books” में साल की किताबें हैं.'] }
  },
  {
    id: 'expense-add', tab: 'expenses', need: ['submitExpenses', 'view'], kw: 'expense voucher bill spent purchase vendor add खर्च व्हाउचर बिल खर्चा',
    en: { t: 'Add an expense (with its bill)', s: ['Open Expenses → “Add expense”.', 'Fill the date, the head, paid to, the amount and how it was paid; add a photo or PDF of the bill.', 'For a lift head, choose which lift it was for.', 'Save: it waits for approval by the committee, then gets a voucher number.'] },
    mr: { t: 'खर्च नोंदवा (बिलासह)', s: ['“Expenses” → “Add expense” उघडा.', 'तारीख, खर्चाचे शीर्षक (head), कोणाला दिले, रक्कम आणि कसे दिले ते भरा; बिलाचा फोटो किंवा PDF जोडा.', 'लिफ्टचा खर्च असल्यास कोणत्या लिफ्टसाठी ते निवडा.', 'सेव्ह करा: समितीच्या मंजुरीनंतर व्हाउचर क्रमांक मिळतो.'] },
    hi: { t: 'खर्च दर्ज करें (बिल के साथ)', s: ['“Expenses” → “Add expense” खोलें.', 'तारीख, खर्च का मद (head), किसे दिया, राशि और भुगतान का तरीका भरें; बिल की फ़ोटो या PDF जोड़ें.', 'लिफ़्ट का खर्च हो तो कौन-सी लिफ़्ट, यह चुनें.', 'सेव करें: समिति की मंज़ूरी के बाद वाउचर नंबर मिलता है.'] }
  },
  {
    id: 'expense-approve', tab: 'expenses', need: ['approveExpenses'], kw: 'approve reject expense voucher waiting मंजूर नामंजूर स्वीकृत अस्वीकार',
    en: { t: 'Approve or reject an expense', s: ['Open Expenses → “Expenses” and open one waiting for approval.', 'Check the bill and the amount. For an MSEB bill, a note “Possibly already recorded” means the same payment may already be in the expenses.', 'Press “Approve” (it gets a voucher number) or “Reject” with the reason.', 'For a sheet of several bills, “Approve all on this sheet”.'] },
    mr: { t: 'खर्च मंजूर किंवा नामंजूर करा', s: ['“Expenses” → “Expenses” उघडा आणि मंजुरीसाठी थांबलेला खर्च उघडा.', 'बिल आणि रक्कम तपासा. MSEB बिलावर “Possibly already recorded” दिसल्यास तीच रक्कम आधीच नोंदलेली असू शकते.', '“Approve” दाबा (व्हाउचर क्रमांक मिळतो) किंवा कारण देऊन “Reject”.', 'अनेक बिलांच्या शीटसाठी “Approve all on this sheet”.'] },
    hi: { t: 'खर्च मंज़ूर या अस्वीकार करें', s: ['“Expenses” → “Expenses” खोलें और मंज़ूरी के लिए रुका खर्च खोलें.', 'बिल और राशि जाँचें. MSEB बिल पर “Possibly already recorded” दिखे तो वही भुगतान पहले से दर्ज हो सकता है.', '“Approve” दबाएँ (वाउचर नंबर मिलता है) या कारण के साथ “Reject”.', 'कई बिलों की शीट के लिए “Approve all on this sheet”.'] }
  },
  {
    id: 'expense-pay', tab: 'expenses', need: ['payExpenses'], kw: 'pay paid cheque neft vendor payment made payback advance भुगतान चेक दिले',
    en: { t: 'Record that an approved expense was paid', s: ['Open Expenses → “Payments made” (or “Approved, not paid yet” in the list).', 'Open the expense and press “Record payment”: date, mode and cheque / UTR number.', 'Money a staff member spent from their own pocket is paid back in “Staff paybacks”.'] },
    mr: { t: 'मंजूर खर्च दिल्याची नोंद', s: ['“Expenses” → “Payments made” उघडा (किंवा यादीतील “Approved, not paid yet”).', 'खर्च उघडा आणि “Record payment” दाबा: तारीख, पद्धत आणि चेक / UTR क्रमांक.', 'कर्मचाऱ्याने स्वतःच्या खिशातून केलेला खर्च “Staff paybacks” मधून परत दिला जातो.'] },
    hi: { t: 'मंज़ूर खर्च के भुगतान की एंट्री', s: ['“Expenses” → “Payments made” खोलें (या सूची में “Approved, not paid yet”).', 'खर्च खोलें और “Record payment” दबाएँ: तारीख, तरीका और चेक / UTR नंबर.', 'कर्मचारी ने अपनी जेब से जो खर्च किया, वह “Staff paybacks” से लौटाया जाता है.'] }
  },
  {
    id: 'bills', tab: 'bills', need: ['generateBills', 'view'], kw: 'monthly bill maintenance generate draft approve publish email देखभाल बिल मासिक',
    en: { t: 'Monthly maintenance bills: draft, approve, publish', s: ['Bills → “Make draft bills for review”.', 'Open the draft in “Bills for review”; each approver (as set in “Who approves the bills”) checks it and presses “Approve”, or “Return for changes”.', 'When all have approved, press “Send the email to the Society”.', 'The Website administrator then presses “Publish to the members”: the bills reach the unit accounts and the members’ pages.'], n: 'Bills not yet sent can be withdrawn by the Website administrator: Bills → “Withdraw the latest month’s bills”.' },
    mr: { t: 'मासिक देखभाल बिले: मसुदा, मंजुरी, प्रसिद्ध', s: ['“Bills” → “Make draft bills for review”.', '“Bills for review” मध्ये मसुदा उघडा; प्रत्येक मंजूरकर्ता (“Who approves the bills” प्रमाणे) तपासून “Approve” किंवा “Return for changes” दाबतो.', 'सर्वांनी मंजूर केल्यावर “Send the email to the Society” दाबा.', 'नंतर Website administrator “Publish to the members” दाबतो: बिले युनिट खात्यांत आणि सदस्यांच्या पानांवर जातात.'], n: 'न पाठवलेली बिले Website administrator “Withdraw the latest month’s bills” ने मागे घेऊ शकतो.' },
    hi: { t: 'मासिक मेंटेनेंस बिल: ड्राफ़्ट, मंज़ूरी, प्रकाशन', s: ['“Bills” → “Make draft bills for review”.', '“Bills for review” में ड्राफ़्ट खोलें; हर मंज़ूरकर्ता (“Who approves the bills” के अनुसार) जाँचकर “Approve” या “Return for changes” दबाता है.', 'सबकी मंज़ूरी के बाद “Send the email to the Society” दबाएँ.', 'फिर Website administrator “Publish to the members” दबाता है: बिल यूनिट खातों और सदस्यों के पेज पर पहुँचते हैं.'], n: 'जो बिल अभी भेजे नहीं गए, उन्हें Website administrator “Withdraw the latest month’s bills” से वापस ले सकता है.' }
  },
  {
    id: 'demand', tab: 'bills', need: ['generateBills', 'view'], kw: 'demand bill defaulter large dues penal interest pressure arrears थकबाकी मागणी बकाया',
    en: { t: 'Demand bills for units with large dues', s: ['Bills → “Demand bills for chosen units”.', 'Give the dues above which units are listed and press “List the units”; untick any to leave out.', 'Press “Make draft demand bills for review”. They are approved, emailed and published like the monthly bills.'], n: 'The penal interest is shown as a warning of what will be charged if not paid; it is not added.' },
    mr: { t: 'मोठी थकबाकी असलेल्या युनिट्सना मागणी बिले', s: ['“Bills” → “Demand bills for chosen units”.', 'किती थकबाकीपेक्षा जास्त असलेली युनिट्स हवीत ती रक्कम द्या आणि “List the units” दाबा; नको असलेली युनिट्स अनटिक करा.', '“Make draft demand bills for review” दाबा. मासिक बिलांप्रमाणेच मंजुरी, ईमेल आणि प्रसिद्ध.'], n: 'दंड व्याज फक्त इशारा म्हणून दाखवले जाते; ते आकारले जात नाही.' },
    hi: { t: 'बड़े बकाये वाले यूनिटों को डिमांड बिल', s: ['“Bills” → “Demand bills for chosen units”.', 'कितने बकाये से ऊपर वाले यूनिट चाहिए, वह राशि दें और “List the units” दबाएँ; जिन्हें छोड़ना हो उनका निशान हटाएँ.', '“Make draft demand bills for review” दबाएँ. मासिक बिलों की तरह मंज़ूरी, ईमेल और प्रकाशन.'], n: 'दंड ब्याज केवल चेतावनी के रूप में दिखता है; जोड़ा नहीं जाता.' }
  },
  {
    id: 'charges', tab: 'bills', need: ['generateBills'], kw: 'charges recover legal notice postage xerox fee deemed conveyance शुल्क वसूली',
    en: { t: 'Add charges to recover from units (fees, notices, postage)', s: ['Bills → “Charges to recover from units”.', 'Choose the charge, put the amounts (or “Put it for all units shown”).', 'Press “Add the charges”: they appear on the next bills.'] },
    mr: { t: 'युनिट्सकडून वसूल करायचे शुल्क जोडा', s: ['“Bills” → “Charges to recover from units”.', 'शुल्क निवडा, रकमा भरा (किंवा “Put it for all units shown”).', '“Add the charges” दाबा: ते पुढील बिलांवर येतात.'] },
    hi: { t: 'यूनिटों से वसूलने वाले शुल्क जोड़ें', s: ['“Bills” → “Charges to recover from units”.', 'शुल्क चुनें, राशि भरें (या “Put it for all units shown”).', '“Add the charges” दबाएँ: ये अगले बिलों पर आते हैं.'] }
  },
  {
    id: 'defaulters', tab: 'defaulters', need: ['view'], kw: 'defaulter list eligibility committee 154B notice dues थकबाकीदार डिफॉल्टर',
    en: { t: 'Defaulters list and committee eligibility', s: ['Open Defaulters: the list, and the units that will become defaulters unless they pay in time.', 'Record written demands served before the website in “Written demands served before this website”.', 'To check whether a person can stand for the committee, use “Check this person”.', '“Print / save PDF” or “Download CSV” for the meeting.'] },
    mr: { t: 'थकबाकीदारांची यादी आणि समिती पात्रता', s: ['“Defaulters” उघडा: यादी आणि वेळेत न भरल्यास थकबाकीदार होणारी युनिट्स.', 'वेबसाइटपूर्वी दिलेल्या लेखी मागण्या “Written demands served before this website” मध्ये नोंदवा.', 'एखादी व्यक्ती समितीसाठी पात्र आहे का ते “Check this person” ने तपासा.', 'सभेसाठी “Print / save PDF” किंवा “Download CSV”.'] },
    hi: { t: 'डिफ़ॉल्टर सूची और समिति पात्रता', s: ['“Defaulters” खोलें: सूची और समय पर न भरने पर डिफ़ॉल्टर बनने वाले यूनिट.', 'वेबसाइट से पहले दी गई लिखित माँगें “Written demands served before this website” में दर्ज करें.', 'कोई व्यक्ति समिति के लिए पात्र है या नहीं, “Check this person” से जाँचें.', 'बैठक के लिए “Print / save PDF” या “Download CSV”.'] }
  },
  {
    id: 'members', tab: 'members', need: ['membersTab'], kw: 'member registration approve request login access agreement new user सदस्य नोंदणी मंजुरी पंजीकरण',
    en: { t: 'Approve a member’s registration', s: ['Open Members → “Requests waiting”.', 'Open the request and check the unit, the name and the relation (owner / tenant) against the Society’s records.', 'Press “Approve” or “Reject” with the reason.', 'On approval the member’s copy of the Member Portal Use Agreement is filed and emailed to the member and the Society.'] },
    mr: { t: 'सदस्याची नोंदणी मंजूर करा', s: ['“Members” → “Requests waiting” उघडा.', 'विनंती उघडा आणि युनिट, नाव आणि नाते (मालक / भाडेकरू) सोसायटीच्या नोंदींशी तपासा.', '“Approve” किंवा कारणासह “Reject” दाबा.', 'मंजुरीनंतर “Member Portal Use Agreement” ची प्रत जतन होते आणि सदस्य व सोसायटीला ईमेल होते.'] },
    hi: { t: 'सदस्य का पंजीकरण मंज़ूर करें', s: ['“Members” → “Requests waiting” खोलें.', 'अनुरोध खोलें और यूनिट, नाम और संबंध (मालिक / किरायेदार) सोसायटी के रिकॉर्ड से मिलाएँ.', '“Approve” या कारण के साथ “Reject” दबाएँ.', 'मंज़ूरी पर “Member Portal Use Agreement” की प्रति सहेजी जाती है और सदस्य व सोसायटी को ईमेल होती है.'] }
  },
  {
    id: 'staff', tab: 'staff', need: ['committee'], kw: 'staff invite accountant manager watchman role access permission कर्मचारी प्रवेश अधिकार',
    en: { t: 'Give a staff member or official access', s: ['Open Staff → “Add staff”: their Google email and the role, then “Invite”.', 'They sign in with that Google account and accept the staff agreement.', 'What each role may do is set in “Access by role”; one person can be changed by opening them in the list.', 'To stop someone, open them and press “Remove access”.'] },
    mr: { t: 'कर्मचारी किंवा अधिकाऱ्याला प्रवेश द्या', s: ['“Staff” → “Add staff”: त्यांचा Google ईमेल आणि भूमिका, मग “Invite”.', 'ते त्या Google खात्याने साइन इन करून कर्मचारी करार स्वीकारतात.', 'प्रत्येक भूमिकेला काय करता येते ते “Access by role” मध्ये; एका व्यक्तीसाठी यादीत त्यांना उघडून बदला.', 'प्रवेश बंद करायचा असल्यास उघडून “Remove access” दाबा.'] },
    hi: { t: 'कर्मचारी या अधिकारी को एक्सेस दें', s: ['“Staff” → “Add staff”: उनका Google ईमेल और भूमिका, फिर “Invite”.', 'वे उसी Google खाते से साइन इन करके कर्मचारी अनुबंध स्वीकार करते हैं.', 'हर भूमिका क्या कर सकती है, यह “Access by role” में; किसी एक व्यक्ति के लिए सूची में उन्हें खोलकर बदलें.', 'एक्सेस बंद करने के लिए खोलकर “Remove access” दबाएँ.'] }
  },
  {
    id: 'lift-mseb', tab: 'expenses', need: ['committee', 'liftContact'], kw: 'lift mseb msedcl electricity light bill meter late payment fine delayed लिफ्ट वीज बिल बिजली दंड',
    en: { t: 'Enter a lift’s MSEB bills, month by month', s: ['Open Expenses → “Lift account” and choose the lift.', 'Open “Enter the lift’s MSEB bills, month by month”, give the months and press “List the months”.', 'Type the bill amount; if paid after the due date, type what the cheque paid in “Amount paid”.', 'Press “Save the bills”. A lift’s point of contact sends them for the committee’s approval.'], n: 'The difference is shown as “paid more for late payment” in the Lift account.' },
    mr: { t: 'लिफ्टची MSEB बिले महिन्यानुसार भरा', s: ['“Expenses” → “Lift account” उघडा आणि लिफ्ट निवडा.', '“Enter the lift’s MSEB bills, month by month” उघडा, महिने द्या आणि “List the months” दाबा.', 'बिलाची रक्कम भरा; देय तारखेनंतर भरले असल्यास चेकने दिलेली रक्कम “Amount paid” मध्ये भरा.', '“Save the bills” दाबा. लिफ्टचा संपर्क व्यक्ती ती समितीच्या मंजुरीसाठी पाठवतो.'], n: 'फरक Lift account मध्ये “paid more for late payment” म्हणून दिसतो.' },
    hi: { t: 'लिफ़्ट के MSEB बिल महीने-दर-महीने भरें', s: ['“Expenses” → “Lift account” खोलें और लिफ़्ट चुनें.', '“Enter the lift’s MSEB bills, month by month” खोलें, महीने दें और “List the months” दबाएँ.', 'बिल की राशि भरें; नियत तारीख के बाद भरा हो तो चेक की राशि “Amount paid” में भरें.', '“Save the bills” दबाएँ. लिफ़्ट का संपर्क व्यक्ति इन्हें समिति की मंज़ूरी के लिए भेजता है.'], n: 'अंतर Lift account में “paid more for late payment” के रूप में दिखता है.' }
  },
  {
    id: 'lift-recover', tab: 'expenses', need: ['committee'], kw: 'lift electricity recover sgm resolution c wing d wing share units separate bill fixed लिफ्ट वसुली विंग',
    en: { t: 'Recover the lift electricity from the lift’s units', s: ['Expenses → “Lift account” → “Recover the lift electricity from the lift’s units”.', 'For each lift choose: a line in the monthly bill or separate bills; actual or a fixed amount; the bill amount or the amount paid; the first MSEB bill month. “Save as prepared”.', 'After the General Body passes it, give the resolution and press “Switch on with the resolution…”.', 'Then “Recover these … bills” (actual), or charge the fixed amount and settle once a year. Separate bills: “Make the lift electricity bills (draft for approval)…”, then approve and publish in Bills.'], n: 'The per-unit figures for the meeting are in “Lift electricity per unit, for the General Body”.' },
    mr: { t: 'लिफ्टचे वीज बिल त्या लिफ्टच्या युनिट्सकडून वसूल करा', s: ['“Expenses” → “Lift account” → “Recover the lift electricity from the lift’s units”.', 'प्रत्येक लिफ्टसाठी निवडा: मासिक बिलात वेगळी ओळ की वेगळी बिले; प्रत्यक्ष की ठराविक रक्कम; बिलाची रक्कम की भरलेली रक्कम; पहिला MSEB बिल महिना. “Save as prepared”.', 'सर्वसाधारण सभेने ठराव मंजूर केल्यावर ठराव भरा आणि “Switch on with the resolution…” दाबा.', 'मग “Recover these … bills” (प्रत्यक्ष), किंवा ठराविक रक्कम आणि वर्षातून एकदा हिशोब. वेगळ्या बिलांसाठी “Make the lift electricity bills (draft for approval)…”, मग “Bills” मध्ये मंजुरी व प्रसिद्ध.'], n: 'सभेसाठी प्रति युनिट आकडे “Lift electricity per unit, for the General Body” मध्ये आहेत.' },
    hi: { t: 'लिफ़्ट का बिजली खर्च उसके यूनिटों से वसूलें', s: ['“Expenses” → “Lift account” → “Recover the lift electricity from the lift’s units”.', 'हर लिफ़्ट के लिए चुनें: मासिक बिल में अलग लाइन या अलग बिल; वास्तविक या तय राशि; बिल राशि या भुगतान की गई राशि; पहला MSEB बिल महीना. “Save as prepared”.', 'आम सभा के प्रस्ताव पास करने पर प्रस्ताव भरें और “Switch on with the resolution…” दबाएँ.', 'फिर “Recover these … bills” (वास्तविक), या तय राशि और साल में एक बार हिसाब. अलग बिलों के लिए “Make the lift electricity bills (draft for approval)…”, फिर “Bills” में मंज़ूरी और प्रकाशन.'], n: 'बैठक के लिए प्रति यूनिट आँकड़े “Lift electricity per unit, for the General Body” में हैं.' }
  },
  {
    id: 'lift-contact', tab: 'expenses', need: ['committee', 'liftContact'], kw: 'point of contact lift wing responsible person sagar संपर्क जबाबदार जिम्मेदार',
    en: { t: 'Lift point of contact', s: ['A member of the wing is first invited in Staff with the role “Lift point of contact”.', 'Expenses → “Lift account” → “Points of contact”: pick a person for each lift and save.', 'The point of contact sees only that lift, enters its MSEB, AMC and repair bills, and the committee approves them.'] },
    mr: { t: 'लिफ्टसाठी संपर्क व्यक्ती', s: ['विंगमधील सदस्याला आधी “Staff” मध्ये “Lift point of contact” भूमिकेने आमंत्रित करा.', '“Expenses” → “Lift account” → “Points of contact”: प्रत्येक लिफ्टसाठी व्यक्ती निवडा आणि सेव्ह करा.', 'संपर्क व्यक्तीला फक्त ती लिफ्ट दिसते; ती MSEB, AMC आणि दुरुस्ती बिले भरते आणि समिती मंजूर करते.'] },
    hi: { t: 'लिफ़्ट के लिए संपर्क व्यक्ति', s: ['विंग के सदस्य को पहले “Staff” में “Lift point of contact” भूमिका से आमंत्रित करें.', '“Expenses” → “Lift account” → “Points of contact”: हर लिफ़्ट के लिए व्यक्ति चुनें और सेव करें.', 'संपर्क व्यक्ति को केवल वही लिफ़्ट दिखती है; वह MSEB, AMC और मरम्मत के बिल भरता है और समिति मंज़ूर करती है.'] }
  },
  {
    id: 'meeting', tab: 'meetings', need: ['committeeView'], kw: 'agm sgm general body meeting vote voting online hybrid quorum roll सभा मतदान बैठक',
    en: { t: 'Hold a General Body meeting with online voting', s: ['Meetings → “New general body meeting” (or “New practice meeting” to try it with members first).', '“Add an item” for each resolution, then “Build the roll” and “Save the roll”.', '“Give notice to members”; on the day “Open the session”. Members mark themselves present on their page.', 'For each item “Open voting” (give the minutes allowed), then “Close voting and count”. Votes of those present in person are entered on the console.', '“Close the meeting” at the end.'] },
    mr: { t: 'ऑनलाइन मतदानासह सर्वसाधारण सभा', s: ['“Meetings” → “New general body meeting” (किंवा सदस्यांसोबत आधी सराव करण्यासाठी “New practice meeting”).', 'प्रत्येक ठरावासाठी “Add an item”, मग “Build the roll” आणि “Save the roll”.', '“Give notice to members”; सभेच्या दिवशी “Open the session”. सदस्य आपल्या पानावर उपस्थिती नोंदवतात.', 'प्रत्येक विषयासाठी “Open voting” (मिनिटे द्या), मग “Close voting and count”. प्रत्यक्ष उपस्थितांची मते कन्सोलवर भरली जातात.', 'शेवटी “Close the meeting”.'] },
    hi: { t: 'ऑनलाइन मतदान के साथ आम सभा', s: ['“Meetings” → “New general body meeting” (या पहले सदस्यों के साथ अभ्यास के लिए “New practice meeting”).', 'हर प्रस्ताव के लिए “Add an item”, फिर “Build the roll” और “Save the roll”.', '“Give notice to members”; बैठक के दिन “Open the session”. सदस्य अपने पेज पर उपस्थिति दर्ज करते हैं.', 'हर विषय के लिए “Open voting” (मिनट दें), फिर “Close voting and count”. व्यक्तिगत रूप से उपस्थित लोगों के वोट कंसोल पर भरे जाते हैं.', 'अंत में “Close the meeting”.'] }
  },
  {
    id: 'tie', tab: 'meetings', need: ['committeeView'], kw: 'tie equal votes revote casting vote draw समान मते बराबर वोट',
    en: { t: 'Equal votes: re-vote or casting vote', s: ['When the count is equal, the item shows “The votes are equal”.', 'Press “Hold a re-vote” to vote again (the first count stays on record), or, if the meeting allows it and the bye-laws give it, the Chairman gives the casting vote with a reason.'] },
    mr: { t: 'समान मते: पुन्हा मतदान किंवा निर्णायक मत', s: ['मते समान असल्यास विषयावर “The votes are equal” दिसते.', 'पुन्हा मतदानासाठी “Hold a re-vote” दाबा (पहिली मोजणी नोंदीत राहते), किंवा सभेत परवानगी असल्यास आणि उपविधीनुसार अध्यक्ष कारणासह निर्णायक मत देतात.'] },
    hi: { t: 'बराबर वोट: दोबारा मतदान या निर्णायक मत', s: ['वोट बराबर हों तो विषय पर “The votes are equal” दिखता है.', 'दोबारा मतदान के लिए “Hold a re-vote” दबाएँ (पहली गिनती रिकॉर्ड में रहती है), या बैठक में अनुमति हो और उपनियम देते हों तो अध्यक्ष कारण सहित निर्णायक मत देते हैं.'] }
  },
  {
    id: 'minutes', tab: 'meetings', need: ['committeeView'], kw: 'minutes mom record resolution pdf chairman approve इतिवृत्त कार्यवृत्त',
    en: { t: 'Minutes of the meeting', s: ['After “Close the meeting”, press “Draft the minutes”: they are written from the record.', 'The Secretary completes the blanks and presses “Save the draft”.', 'The Chairman, from his own sign-in, presses “Approve the minutes (Chairman)”.', '“Publish to members and email the Society (PDF)”; then “Email each voter their votes and the results”.'] },
    mr: { t: 'सभेचे इतिवृत्त', s: ['“Close the meeting” नंतर “Draft the minutes” दाबा: नोंदीतून इतिवृत्त तयार होते.', 'सचिव रिकाम्या जागा भरतात आणि “Save the draft” दाबतात.', 'अध्यक्ष स्वतःच्या साइन-इनमधून “Approve the minutes (Chairman)” दाबतात.', '“Publish to members and email the Society (PDF)”; मग “Email each voter their votes and the results”.'] },
    hi: { t: 'बैठक का कार्यवृत्त', s: ['“Close the meeting” के बाद “Draft the minutes” दबाएँ: रिकॉर्ड से कार्यवृत्त बनता है.', 'सचिव खाली जगहें भरकर “Save the draft” दबाते हैं.', 'अध्यक्ष अपने साइन-इन से “Approve the minutes (Chairman)” दबाते हैं.', '“Publish to members and email the Society (PDF)”; फिर “Email each voter their votes and the results”.'] }
  },
  {
    id: 'letters', tab: 'letters', need: ['letters'], kw: 'letter inward outward correspondence register scan पत्र आवक जावक पत्राचार',
    en: { t: 'Record a letter received or sent', s: ['Open Correspondence → “Record a letter received” or “Record a letter sent”.', 'Fill the date, from / to, subject and the unit if it concerns one; add the scan.', 'Save: it gets its IN/… or OUT/… number. “Download register (CSV)” for the register.'] },
    mr: { t: 'आलेले किंवा पाठवलेले पत्र नोंदवा', s: ['“Correspondence” → “Record a letter received” किंवा “Record a letter sent”.', 'तारीख, कोणाकडून / कोणाला, विषय आणि संबंधित युनिट भरा; स्कॅन जोडा.', 'सेव्ह करा: IN/… किंवा OUT/… क्रमांक मिळतो. रजिस्टरसाठी “Download register (CSV)”.'] },
    hi: { t: 'आया या भेजा पत्र दर्ज करें', s: ['“Correspondence” → “Record a letter received” या “Record a letter sent”.', 'तारीख, किससे / किसे, विषय और संबंधित यूनिट भरें; स्कैन जोड़ें.', 'सेव करें: IN/… या OUT/… नंबर मिलता है. रजिस्टर के लिए “Download register (CSV)”.'] }
  },
  {
    id: 'documents', tab: 'documents', need: ['view'], kw: 'document upload file pdf keep store minutes audit report कागदपत्र दस्तावेज़',
    en: { t: 'Keep a document', s: ['Open Documents → “Add a document”.', 'Give a title, the category and the year, choose the file and press “Upload”.', 'Who can open it depends on the category (committee, accounts team, members allowed to see the accounts).'] },
    mr: { t: 'कागदपत्र जतन करा', s: ['“Documents” → “Add a document” उघडा.', 'शीर्षक, वर्ग आणि वर्ष द्या, फाइल निवडा आणि “Upload” दाबा.', 'कोण उघडू शकतो ते वर्गावर अवलंबून असते.'] },
    hi: { t: 'दस्तावेज़ रखें', s: ['“Documents” → “Add a document” खोलें.', 'शीर्षक, श्रेणी और वर्ष दें, फ़ाइल चुनें और “Upload” दबाएँ.', 'कौन खोल सकता है, यह श्रेणी पर निर्भर है.'] }
  },
  {
    id: 'notice', tab: 'website', need: ['website'], kw: 'notice announcement website publish members circular सूचना नोटीस',
    en: { t: 'Put a notice on the website', s: ['Open Website → “Notices”.', 'Write the notice and press “Publish notice”.'] },
    mr: { t: 'वेबसाइटवर सूचना लावा', s: ['“Website” → “Notices” उघडा.', 'सूचना लिहा आणि “Publish notice” दाबा.'] },
    hi: { t: 'वेबसाइट पर सूचना लगाएँ', s: ['“Website” → “Notices” खोलें.', 'सूचना लिखें और “Publish notice” दबाएँ.'] }
  },
  {
    id: 'contact', tab: 'website', need: ['website'], kw: 'society email phone contact number change maintenance page संपर्क ईमेल फोन',
    en: { t: 'Change the Society’s email or phone shown on the website', s: ['Open Website → “Committee and contact”.', 'Change “Society email” or “Society contact number” and press “Save contact details”. Every page that shows them changes.'] },
    mr: { t: 'वेबसाइटवरील सोसायटीचा ईमेल किंवा फोन बदला', s: ['“Website” → “Committee and contact” उघडा.', '“Society email” किंवा “Society contact number” बदला आणि “Save contact details” दाबा. सगळीकडे बदल होतो.'] },
    hi: { t: 'वेबसाइट पर सोसायटी का ईमेल या फ़ोन बदलें', s: ['“Website” → “Committee and contact” खोलें.', '“Society email” या “Society contact number” बदलें और “Save contact details” दबाएँ. हर जगह बदल जाता है.'] }
  },
  {
    id: 'pause', tab: 'website', need: ['webAdmin'], kw: 'pause website emergency maintenance down stop resume बंद देखभाल',
    en: { t: 'Pause the website in an emergency', s: ['Website → “Pause the website (emergency)”.', 'Press “Pause the website now”; members see the maintenance page.', '“Resume the website” when it is fixed.'] },
    mr: { t: 'आपत्कालीन स्थितीत वेबसाइट थांबवा', s: ['“Website” → “Pause the website (emergency)”.', '“Pause the website now” दाबा; सदस्यांना देखभाल पान दिसते.', 'दुरुस्त झाल्यावर “Resume the website”.'] },
    hi: { t: 'आपात स्थिति में वेबसाइट रोकें', s: ['“Website” → “Pause the website (emergency)”.', '“Pause the website now” दबाएँ; सदस्यों को मेंटेनेंस पेज दिखता है.', 'ठीक होने पर “Resume the website”.'] }
  },
  {
    id: 'correction', tab: 'units', need: ['view'], kw: 'unit account correction wrong balance adjust ledger mistake दुरुस्ती सुधार खाते',
    en: { t: 'Correct a unit’s account', s: ['Open Units and open the unit.', 'In “Add a correction” give the amount, whether it adds to or reduces the dues, and the reason.', 'Press “Add correction” and confirm with the reason; it is kept in the unit’s history and the activity log.'] },
    mr: { t: 'युनिटच्या खात्यात दुरुस्ती', s: ['“Units” उघडा आणि युनिट उघडा.', '“Add a correction” मध्ये रक्कम, थकबाकी वाढते की कमी होते, आणि कारण द्या.', '“Add correction” दाबा आणि कारणासह पुष्टी करा; ते युनिटच्या इतिहासात आणि नोंदवहीत राहते.'] },
    hi: { t: 'यूनिट के खाते में सुधार', s: ['“Units” खोलें और यूनिट खोलें.', '“Add a correction” में राशि, बकाया बढ़ता है या घटता है, और कारण दें.', '“Add correction” दबाएँ और कारण के साथ पुष्टि करें; यह यूनिट के इतिहास और गतिविधि लॉग में रहता है.'] }
  },
  {
    id: 'transfer', tab: 'transfers', need: ['view'], kw: 'transfer flat sale new owner membership nomination हस्तांतरण विक्री नवीन मालक',
    en: { t: 'Membership transfer (flat sold)', s: ['Open Transfers → “Start a transfer…”.', 'Tick the documents received from the checklist and record the decision.', '“Save and mark completed” when the transfer is done.'] },
    mr: { t: 'सदस्यत्व हस्तांतरण (सदनिका विक्री)', s: ['“Transfers” → “Start a transfer…”.', 'तपासणी यादीतील मिळालेली कागदपत्रे खूण करा आणि निर्णय नोंदवा.', 'हस्तांतरण पूर्ण झाल्यावर “Save and mark completed”.'] },
    hi: { t: 'सदस्यता हस्तांतरण (फ़्लैट बिक्री)', s: ['“Transfers” → “Start a transfer…”.', 'चेकलिस्ट से मिले दस्तावेज़ों पर निशान लगाएँ और निर्णय दर्ज करें.', 'हस्तांतरण पूरा होने पर “Save and mark completed”.'] }
  },
  {
    id: 'reports', tab: 'reports', need: ['view'], kw: 'report year summary member statement collections audit csv print अहवाल रिपोर्ट',
    en: { t: 'Reports for the year, a member, or collections', s: ['Open Reports and choose: “Year summary”, “Member-wise statement”, “Billing by head”, “Collections”, “Tally books” or “Year closing”.', '“Print” or “Download CSV”.'] },
    mr: { t: 'वर्ष, सदस्य किंवा वसुलीचे अहवाल', s: ['“Reports” उघडा आणि निवडा: “Year summary”, “Member-wise statement”, “Billing by head”, “Collections”, “Tally books” किंवा “Year closing”.', '“Print” किंवा “Download CSV”.'] },
    hi: { t: 'साल, सदस्य या वसूली की रिपोर्ट', s: ['“Reports” खोलें और चुनें: “Year summary”, “Member-wise statement”, “Billing by head”, “Collections”, “Tally books” या “Year closing”.', '“Print” या “Download CSV”.'] }
  },
  {
    id: 'activity', tab: 'activity', need: ['webAdmin'], kw: 'activity log audit who changed history trail नोंद इतिहास गतिविधि',
    en: { t: 'Who changed what (activity log)', s: ['Open Activity: every change with who made it, when and the reason given.', 'From a unit’s page, “Who changed this account” shows only that unit.'] },
    mr: { t: 'कोणी काय बदलले (नोंदवही)', s: ['“Activity” उघडा: प्रत्येक बदल, कोणी, केव्हा आणि दिलेले कारण.', 'युनिटच्या पानावरील “Who changed this account” फक्त त्या युनिटचे बदल दाखवते.'] },
    hi: { t: 'किसने क्या बदला (गतिविधि लॉग)', s: ['“Activity” खोलें: हर बदलाव, किसने, कब और दिया गया कारण.', 'यूनिट के पेज पर “Who changed this account” केवल उस यूनिट के बदलाव दिखाता है.'] }
  },
  {
    id: 'deposits', tab: 'deposits', need: ['view'], kw: 'fixed deposit fd term deposit interest certificate tds maturity investment sinking fund मुदत ठेव एफडी व्याज सावधि जमा ब्याज',
    en: { t: 'Fixed deposits and the yearly interest certificate', s: ['Open Deposits.', 'Open “Enter the bank’s interest certificate for a year”, give the financial year and paste the certificate’s lines (and its Total line); choose the PDF to keep it in Documents.', 'Press “Check the lines”: the sums are checked against the total. Then save.', 'For each deposit press “Change” to add the rate, the opening and maturity dates and the fund.', 'Deposits maturing within 60 days are marked; members allowed the accounts see the list with shortened account numbers.'] },
    mr: { t: 'मुदत ठेवी आणि वार्षिक व्याज प्रमाणपत्र', s: ['“Deposits” उघडा.', '“Enter the bank’s interest certificate for a year” उघडा, आर्थिक वर्ष द्या आणि प्रमाणपत्रातील ओळी (आणि Total ओळ) पेस्ट करा; PDF “Documents” मध्ये ठेवण्यासाठी निवडा.', '“Check the lines” दाबा: बेरीज एकूण रकमेशी तपासली जाते. मग सेव्ह करा.', 'प्रत्येक ठेवीसाठी “Change” दाबून व्याजदर, ठेव व मुदतपूर्ती तारखा आणि निधी भरा.', '६० दिवसांत मुदत संपणाऱ्या ठेवी दाखवल्या जातात; खाते पाहण्याची परवानगी असलेल्या सदस्यांना लहान केलेल्या खाते क्रमांकांसह यादी दिसते.'] },
    hi: { t: 'सावधि जमा (FD) और वार्षिक ब्याज प्रमाणपत्र', s: ['“Deposits” खोलें.', '“Enter the bank’s interest certificate for a year” खोलें, वित्त वर्ष दें और प्रमाणपत्र की पंक्तियाँ (और Total पंक्ति) पेस्ट करें; PDF को “Documents” में रखने के लिए चुनें.', '“Check the lines” दबाएँ: जोड़ कुल राशि से जाँचा जाता है. फिर सेव करें.', 'हर जमा के लिए “Change” दबाकर ब्याज दर, खोलने और परिपक्वता की तारीख और फ़ंड भरें.', '60 दिनों में परिपक्व होने वाली जमाएँ चिह्नित होती हैं; खाते देखने की अनुमति वाले सदस्यों को छोटे खाता नंबरों के साथ सूची दिखती है.'] }
  },
  {
    id: 'backup', tab: 'settings', need: ['committee'], kw: 'backup restore data safe copy बॅकअप बैकअप',
    en: { t: 'Back up the website’s data', s: ['Settings → “Full backups of the website’s data (scheduled)”.', 'Set the schedule and “Save the schedule”, or “Back up everything now”.', '“Show the backups…” lists them; restoring is for the Website administrator.'] },
    mr: { t: 'वेबसाइटच्या माहितीचा बॅकअप', s: ['“Settings” → “Full backups of the website’s data (scheduled)”.', 'वेळापत्रक ठरवून “Save the schedule”, किंवा “Back up everything now”.', '“Show the backups…” यादी दाखवते; पुनर्स्थापना Website administrator करतो.'] },
    hi: { t: 'वेबसाइट के डेटा का बैकअप', s: ['“Settings” → “Full backups of the website’s data (scheduled)”.', 'समय तय करके “Save the schedule”, या “Back up everything now”.', '“Show the backups…” सूची दिखाता है; रिस्टोर Website administrator करता है.'] }
  }
];

// a few words people use for the same thing
const SYN = {
  reconcile: ['bank', 'match'], reconciliation: ['bank', 'match'], brs: ['bank', 'match'], passbook: ['bank', 'statement'],
  pavti: ['receipt'], receipt: ['payment'], collection: ['payment', 'receipt'], voucher: ['expense'], bill: ['bills'], mom: ['minutes'],
  agm: ['meeting'], sgm: ['meeting'], vote: ['meeting', 'voting'], election: ['meeting'], defaulter: ['defaulters', 'dues'],
  login: ['member', 'registration'], password: ['member', 'access'], electricity: ['mseb'], light: ['mseb'], lift: ['lift']
};

const norm = (t) => String(t || '').toLowerCase().normalize('NFC').replace(/[“”"'’‘(),.:;!?/…→✓-]+/g, ' ');
const STOP = new Set('the a an to how do does i we can could of in on for and or is are my our what where when which with it this that be get add make से का की के में है को कैसे करें क्या और या कसे करायचे काय आणि किंवा मध्ये चा ची चे ला'.split(' '));
const words = (t) => norm(t).split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w));
const textOf = (a, l) => [a[l].t, ...(a[l].s || []), a[l].n || ''].join(' ');

/** The articles a person may see (any of the permissions), with the "?" button texts of the pages added (English). */
export function articlesFor(canDo) {
  const own = ARTICLES.filter((a) => !a.need?.length || a.need.some((p) => canDo(p)));
  const buttons = Object.entries(HELP).map(([sel, [t, x]]) => ({ id: `btn:${sel}`, tab: '', need: [], kw: '', button: true,
    en: { t: `What “${t}” does`, s: [x] } }));
  return [...own, ...buttons];
}

/** Scores the articles for a question, in every language: [{ a, score }], best first. */
export function search(list, q, asks = []) {
  const qs = words(q).flatMap((w) => [w, ...(SYN[w] || [])]);
  if (!qs.length) return [];
  const hit = (hay, w) => hay.some((h) => h === w || (w.length >= 3 && h.startsWith(w)) || (w.length >= 4 && h.includes(w)));
  const scored = [...list, ...asks].map((a) => {
    const title = words(['en', 'mr', 'hi'].map((l) => a[l]?.t || '').join(' '));
    const kw = words(a.kw || ''), body = words(['en', 'mr', 'hi'].filter((l) => a[l]).map((l) => textOf(a, l)).join(' '));
    let score = 0;
    for (const w of new Set(qs)) score += (hit(title, w) ? 5 : 0) + (hit(kw, w) ? 3 : 0) + (hit(body, w) ? 1 : 0);
    if (a.button) score *= 0.6;
    return { a, score };
  }).filter((x) => x.score > 0);
  return scored.sort((x, y) => y.score - x.score);
}

/** A question answered by the Website administrator, as an article. */
export const askArticle = (k) => ({ id: `ask:${k.id}`, tab: '', need: [], kw: '', ask: true, en: { t: k.q, s: [k.answer], n: `Answered by the Website administrator${k.answeredAt ? '' : ''}` } });

export function articleHTML(a, lang, canTab) {
  const L = a[lang] ? lang : 'en', x = a[L];
  return `<article class="hg-article">
    <h3>${esc(x.t)}</h3>
    ${a.ask || a.button ? `<p>${esc(x.s[0])}</p>` : `<ol>${x.s.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`}
    ${x.n ? `<p class="small-note">${esc(x.n)}</p>` : ''}
    ${L !== lang ? '<p class="muted small-note">(Only in English.)</p>' : ''}
    ${a.tab && canTab(a.tab) ? `<p><a class="btn btn-small" href="#${esc(a.tab)}">Open ${esc(TAB_NAME[a.tab] || a.tab)}</a></p>` : ''}
  </article>`;
}
const TAB_NAME = { payments: 'Payments', expenses: 'Expenses', bills: 'Bills', defaulters: 'Defaulters', members: 'Members', staff: 'Staff', meetings: 'Meetings', letters: 'Correspondence',
  documents: 'Documents', deposits: 'Deposits', website: 'Website', units: 'Units', transfers: 'Transfers', reports: 'Reports', activity: 'Activity', settings: 'Settings' };

/* ---------- the tab ---------- */
let ctx = null, lang = 'en', asks = [], list = [];
const $ = (s, el = document) => el.querySelector(s);
const UI = {
  en: { ph: 'Ask: e.g. how do I reconcile the bank?', common: 'For your role', none: 'Nothing in the guide for that yet.', ask: 'Send this question to the Website administrator', sent: 'Sent. The answer will appear here and in the search.' },
  mr: { ph: 'विचारा: उदा. बँक जुळवणी कशी करायची?', common: 'तुमच्या भूमिकेसाठी', none: 'यासाठी अजून मार्गदर्शक नाही.', ask: 'हा प्रश्न Website administrator ला पाठवा', sent: 'पाठवला. उत्तर इथे आणि शोधात दिसेल.' },
  hi: { ph: 'पूछें: जैसे बैंक का मिलान कैसे करें?', common: 'आपकी भूमिका के लिए', none: 'इसके लिए अभी गाइड में कुछ नहीं है.', ask: 'यह सवाल Website administrator को भेजें', sent: 'भेज दिया. जवाब यहाँ और खोज में दिखेगा.' }
};

export function initHelpGuide(c) {
  ctx = c;
  try { lang = localStorage.getItem('helpLang') || 'en'; } catch { lang = 'en'; }
  if (!LANGS[lang]) lang = 'en';
  $('#hg-lang').innerHTML = Object.entries(LANGS).map(([k, v]) => `<option value="${k}"${k === lang ? ' selected' : ''}>${v}</option>`).join('');
  $('#hg-lang').addEventListener('change', (e) => { lang = e.target.value; try { localStorage.setItem('helpLang', lang); } catch { /* fine */ } show(); });
  $('#hg-q').addEventListener('input', show);
  $('#hg-results').addEventListener('click', (e) => { const b = e.target.closest('[data-hg]'); if (b) { e.preventDefault(); open(b.dataset.hg); } });
  $('#hg-ask').addEventListener('click', sendAsk);
  $('#hg-asks').addEventListener('click', (e) => { const b = e.target.closest('[data-hg-answer]'); if (b) answer(b.dataset.hgAnswer).catch((err) => alert(ctx.errorText(err))); });
}

export async function loadHelpGuide() {
  list = articlesFor(ctx.canDo);
  const { F, db } = ctx.fb;
  try { asks = (await F.getDocs(F.collection(db, 'helpAsks'))).docs.map((d) => ({ id: d.id, ...d.data() })); } catch { asks = []; }
  show();
  renderAsks();
}

const answered = () => asks.filter((k) => k.answer).map(askArticle);
function show() {
  const q = $('#hg-q').value.trim(), u = UI[lang];
  $('#hg-q').placeholder = u.ph;
  let found;
  if (!q) {
    found = list.filter((a) => !a.button).map((a) => ({ a }));
    $('#hg-head').textContent = found.length ? u.common : u.none;
  } else {
    found = search(list, q, answered()).slice(0, 12);
    $('#hg-head').textContent = found.length ? '' : u.none;
  }
  $('#hg-results').innerHTML = found.map(({ a }) => `<li><a href="#help" data-hg="${esc(a.id)}">${esc((a[lang] || a.en).t)}</a>${a.ask ? ' <span class="pill ok">answered</span>' : ''}</li>`).join('');
  $('#hg-ask-box').hidden = !q;
  $('#hg-ask').textContent = u.ask;
  $('#hg-view').innerHTML = '';
}
function open(id) {
  const a = [...list, ...answered()].find((x) => x.id === id);
  if (!a) return;
  $('#hg-view').innerHTML = articleHTML(a, lang, (t) => ctx.canTab(t));
  $('#hg-view').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function sendAsk() {
  const q = $('#hg-q').value.trim();
  if (q.length < 5) return;
  const { F, db } = ctx.fb, me = ctx.me();
  await ctx.busy($('#hg-ask'), async () => {
    try {
      await F.addDoc(F.collection(db, 'helpAsks'), { q: q.slice(0, 500), lang, by: ctx.uid(), byName: me?.name || '', byRole: me?.role || '', at: F.serverTimestamp(), answer: '' });
      $('#hg-msg').textContent = UI[lang].sent;
      await loadHelpGuide();
    } catch (err) { $('#hg-msg').textContent = ctx.errorText(err); }
  });
}

/** Questions sent: everyone sees their own and the answered ones; the Website administrator answers. */
function renderAsks() {
  const wa = ctx.canDo('webAdmin'), uid = ctx.uid();
  const shown = asks.filter((k) => wa || k.by === uid || k.answer).sort((a, b) => (b.at?.seconds || 0) - (a.at?.seconds || 0));
  $('#hg-asks-wrap').hidden = !shown.length;
  $('#hg-asks').innerHTML = shown.map((k) => `<li><strong>${esc(k.q)}</strong> <span class="muted small-note">${esc(k.byName || '')}${k.byRole ? ` (${esc(k.byRole)})` : ''}</span>
    ${k.answer ? `<p>${esc(k.answer)}</p>` : wa ? `<div class="form-actions"><button class="btn btn-small" type="button" data-hg-answer="${esc(k.id)}">Answer…</button></div>` : '<p class="muted">Waiting for an answer.</p>'}</li>`).join('');
}
async function answer(id) {
  const k = asks.find((x) => x.id === id);
  const text = prompt(`Answer to: ${k.q}`, k.answer || '');
  if (!text || text.trim().length < 3) return;
  const { F, db } = ctx.fb;
  await F.updateDoc(F.doc(db, 'helpAsks', id), { answer: text.trim().slice(0, 2000), answeredBy: ctx.uid(), answeredAt: F.serverTimestamp() });
  await loadHelpGuide();
}
