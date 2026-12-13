const passages=[
 {
  title:'Nazar ayeti', reference:'Kalem 51–52',
  href:'https://kuran.diyanet.gov.tr/tefsir/Kalem-suresi/5322/51-52-ayet-tefsiri',
  text:'وَإِنْ يَكَادُ الَّذِينَ كَفَرُوا لَيُزْلِقُونَكَ بِأَبْصَارِهِمْ لَمَّا سَمِعُوا الذِّكْرَ وَيَقُولُونَ إِنَّهُ لَمَجْنُونٌ ۝ وَمَا هُوَ إِلَّا ذِكْرٌ لِلْعَالَمِينَ',
 },
 {
  title:'Yolculuk duası',reference:'Zuhruf 13–14',
  href:'https://kuran.diyanet.gov.tr/tefsir/Zuhruf-suresi/4338/13-ayet-tefsiri',
  text:'سُبْحَانَ الَّذِي سَخَّرَ لَنَا هَٰذَا وَمَا كُنَّا لَهُ مُقْرِنِينَ ۝ وَإِنَّا إِلَىٰ رَبِّنَا لَمُنْقَلِبُونَ',
 },
];
export function PilotTravelScript(){
 return <section aria-label="Nazar ayeti ve yolculuk duası" className="riders-travel-script">
  {passages.map(({title,reference,href,text})=><figure key={reference}>
   <figcaption><span>{title}</span><a href={href} target="_blank" rel="noopener noreferrer">{reference}</a></figcaption>
   <p lang="ar" dir="rtl">{text}</p>
  </figure>)}
 </section>;
}
