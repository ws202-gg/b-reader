export type Lang = 'mn' | 'en';
export type Pair = Record<Lang, string>;
export type Book = {
  id: string;
  title: Pair;
  author: Pair;
  genre: 'novel' | 'stories' | 'letters' | 'poetry' | 'essays';
  art: number;
  pages: number;
  pct: number;
  own: boolean;
  imported: boolean;
  public: boolean;
  shelf: boolean;
  chapter: Pair;
  text: Pair;
};
export const pair = (mn: string, en = mn): Pair => ({ mn, en });
export const passages = [
  pair(
    'Гэрийн үүдээр өглөөний гэрэл тусахад талын хаяа аль хэдийн цайжээ. Алсад адуу тайван бэлчиж, салхи өвсний толгойг аяархан илбэнэ. Номин хаалганы босгон дээр суусаар тэр өдрийн хамгийн анхны чимээг сонслоо.\n\nЭмээгийнх нь ярьдаг нэг үг санаанд оров. Нутаг гэдэг буцаж ирэх зам биш, чамайг хүлээж байдаг өглөө юм гэж. Тэр үгийг анх удаа ойлгох шиг болов.\n\nЗууханд аргал тасхийн дуугарав. Ээж нь данхтай цайгаа өргөхөд таг нь аяархан жингэнэж, сүүний үнэр гадаах сэрүүн агаартай холилдлоо. Номин аягаа хоёр гардан атгаад өвөлжөөний цаадах жимийг ширтэв. Өчигдөр орой бүрийд хүрэн зурвас төдий харагдаж байсан тэр замаар одоо нэгэн жаал хүү ишиг тэврэн алхаж байлаа.\n\nХүү гэрийн гадаа ирээд малгайгаа засав. «Танайх мөн үү?» гэж тэр асуулаа. Ишиг Номины дууг таньсан мэт чихээ сортойлгон, түүний зүг хүзүүгээ сунгав.',
    'Morning light crossed the threshold of the ger. Beyond the grass, horses grazed against a pale horizon. Nomin sat on the doorstep and listened for the first sound of the day.\n\nShe remembered something her grandmother used to say: home is not the road back, but the morning that waits for you. For the first time, she understood.\n\nThe stove crackled. As her mother lifted the kettle, its lid chimed softly, and the smell of milk mingled with the cool air from outside. Nomin held the cup in both hands and watched the path behind the winter camp. At dusk it had been no more than a brown stroke across the earth. Now a boy was walking along it, carrying a young goat.\n\nAt the door he straightened his cap. “Is this one yours?” he asked. As if recognizing her voice, the kid lifted its ears and stretched its neck toward Nomin.',
  ),
  pair(
    'Бороо зогссон байлаа. Дээврээс унах сүүлчийн дуслууд чулуун зам дээр жижигхэн цагираг зурна. Тэр шүхрээ эвхээд, урьд нь анзаарч байгаагүй нарийн гудамж руу эргэлээ.',
    'The rain had stopped. The last drops from the roofs drew little rings on the paving stones. Folding her umbrella, she turned into a lane she had never noticed before.',
  ),
  pair(
    'Чамд энэ захидлыг элсэн манхны бэлээс бичиж сууна. Эндхийн нам гүмийг үгээр буулгах амаргүй юм. Тэмээний хонх алсад ганцхан удаа дуугараад, дахиад л салхи үлдлээ.',
    'I write to you from the foot of a dune. It is difficult to put this silence into words. A camel bell rings once in the distance, and only the wind remains.',
  ),
];
export const specs: [
  string,
  Pair,
  Pair,
  Book['genre'],
  number,
  number,
  number,
][] = [
  [
    'steppe',
    pair('Талын өглөө', 'Steppe Morning'),
    pair('Б. Тэмүүлэн', 'B. Temuulen'),
    'novel',
    -1,
    248,
    38,
  ],
  [
    'rain',
    pair('Борооны дараах хот', 'City After the Rain'),
    pair('Д. Энхжин', 'D. Enkhjin'),
    'novel',
    0,
    186,
    64,
  ],
  [
    'gobi',
    pair('Говийн захидал', 'Letters from the Gobi'),
    pair('Ц. Мөнхбат', 'Ts. Munkhbat'),
    'letters',
    1,
    152,
    12,
  ],
  [
    'leaves',
    pair('Навчисын чимээ', 'Whisper of Leaves'),
    pair('Номин', 'Nomin'),
    'essays',
    2,
    0,
    0,
  ],
  [
    'wings',
    pair('Тэнгэрийн хаяа', 'The Distant Sky'),
    pair('Л. Саран', 'L. Saran'),
    'poetry',
    3,
    124,
    0,
  ],
  [
    'night',
    pair('Хотын тэмдэглэл', 'City Notebook'),
    pair('Д. Энхжин', 'D. Enkhjin'),
    'stories',
    0,
    98,
    0,
  ],
];
