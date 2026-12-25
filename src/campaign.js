// Campaign data: six chapters, twelve missions on the Eastern Front (1941–1945).
// Player fights with the German side (Axis); enemies are the Red Army.

const cap = (id, en, fa, x, z, radius = 13, initialOwner = 'soviet') => ({
  id, type: 'capture', name: { en, fa }, pos: [x, z], radius, initialOwner,
});
const hold = (id, en, fa, x, z, radius, duration) => ({
  id, type: 'hold', name: { en, fa }, pos: [x, z], radius, duration, initialOwner: 'soviet',
});
const elim = (n, en, fa) => ({
  id: 'eliminate', type: 'eliminate', count: n,
  name: { en: en || `Eliminate ${n} enemies`, fa: fa || `از بین بردن ${n} سرباز دشمن` },
});
const destroy = (n, tanks, en, fa) => ({
  id: 'destroy', type: 'destroy', count: n, tanks,
  name: { en: en || `Destroy ${n} enemy tanks`, fa: fa || `نابودی ${n} تانک دشمن` },
});

export const CHAPTERS = [
  {
    id: 'barbarossa', num: 'I', years: '1941',
    title: { en: 'BARBAROSSA', fa: 'بارباروسا' },
    subtitle: { en: 'June – July 1941 · The border is breached', fa: 'ژوئن – ژوئیهٔ ۱۹۴۱ · مرز شکسته می‌شود' },
    missions: [
      {
        id: '1-1', title: { en: 'The Border', fa: 'مرز' },
        date: { en: '22 June 1941 · 04:15', fa: '۱ تیر ۱۳۲۰ · ۰۴:۱۵' },
        location: { en: 'Bug River Frontier, Poland–USSR', fa: 'مرز رود بوگ، لهستان–شوروی' },
        brief: {
          en: 'At dawn the guns opened along the Bug. The border outpost ahead is still holding. Take it, then break the village of Radyn before the enemy can organise. Watch the sky — Sturmoviks hunt the roads.',
          fa: 'سپیده‌دم توپ‌ها در امتداد رود بوگ به صدا درآمدند. پاسگاه مرزی پیش رو هنوز مقاومت می‌کند. آن را تصرف کنید و سپس روستای رادین را پیش از سازمان‌دهی دشمن بشکنید. مراقب آسمان باشید؛ هواپیماهای ایل-۲ جاده‌ها را شکار می‌کنند.',
        },
        biome: 'fields', style: 'rural', seed: 1101, hour: 9.4, timeFlow: 0.004,
        weather: [{ t: 0, type: 'clear' }, { t: 170, type: 'cloudy' }],
        playerStart: [0, 118],
        villages: [[-38, 62], [42, 8]],
        objectives: [
          cap('outpost', 'Border Outpost', 'پاسگاه مرزی', -38, 62, 12),
          cap('radyn', 'Village of Radyn', 'روستای رادین', 42, 8, 14),
        ],
        enemyCount: 20, allies: 6, difficulty: 0.95,
        loadout: ['kar98k', 'mp40', 'luger'], reserve: {},
        planes: [{ type: 'il2', enemy: true, every: 64, first: 48, bombs: 2 }],
      },
      {
        id: '1-2', title: { en: 'Road to Brest', fa: 'جادهٔ برست' },
        date: { en: '24 June 1941 · 15:30', fa: '۳ تیر 1320 · ۱۵:۳۰' },
        location: { en: 'Mukhavets Crossroads, Belarus', fa: 'چهارراه موخاوتس، بلاروس' },
        brief: {
          en: 'The armoured spearheads need the crossroads and the supply depot. Clear the road, thin out the defenders, then take the depot before nightfall. Expect a counter-attack and enemy air cover.',
          fa: 'نیزه‌های زرهی به چهارراه و انبار مهمات نیاز دارند. جاده را پاک کنید، مدافعان را کم کنید و پیش از شب انبار را تصرف کنید. منتظر پاتک و پوشش هوایی دشمن باشید.',
        },
        biome: 'fields', style: 'rural', seed: 1202, hour: 15.6, timeFlow: 0.004,
        weather: [{ t: 0, type: 'clear' }, { t: 110, type: 'rain' }],
        playerStart: [0, 120],
        villages: [[-10, 58], [56, -44]],
        objectives: [
          cap('road', 'Crossroads', 'چهارراه', -10, 58, 13),
          elim(10),
          cap('depot', 'Supply Depot', 'انبار مهمات', 56, -44, 14),
        ],
        enemyCount: 26, allies: 6, difficulty: 1.0,
        loadout: ['kar98k', 'mp40', 'luger'], reserve: { mp40: 192 },
        planes: [{ type: 'il2', enemy: true, every: 75, first: 55, bombs: 2 }, { type: 'stuka', enemy: false, every: 90, first: 30, bombs: 2 }],
      },
    ],
  },
  {
    id: 'typhoon', num: 'II', years: '1941',
    title: { en: 'TYPHOON', fa: 'تایفون' },
    subtitle: { en: 'October 1941 · Mud and the road to Moscow', fa: 'اکتبر ۱۹۴۱ · گِل و راه مسکو' },
    missions: [
      {
        id: '2-1', title: { en: 'Mud and Mist', fa: 'گِل و مه' },
        date: { en: '12 October 1941 · 07:10', fa: '۲۰ مهر ۱۳۲۰ · ۰۷:۱۰' },
        location: { en: 'Vyazma Railway Line', fa: 'خط راه‌آهن ویازما' },
        brief: {
          en: 'Rain has turned the fields to soup. The railway station sits in fog. Take the station, break the defenders in the fields, then seize the village on the far side.',
          fa: 'باران زمین‌ها را به گل تبدیل کرده است. ایستگاه راه‌آهن در مه فرو رفته. ایستگاه را بگیرید، مدافعان را در دشت بشکنید و سپس روستای آن‌سوی منطقه را تصرف کنید.',
        },
        biome: 'autumn', style: 'rural', seed: 2103, hour: 7.2, timeFlow: 0.004,
        weather: [{ t: 0, type: 'fog' }, { t: 55, type: 'rain' }, { t: 190, type: 'cloudy' }],
        playerStart: [0, 120],
        villages: [[-52, 34], [48, -36]],
        objectives: [
          cap('station', 'Railway Station', 'ایستگاه راه‌آهن', -52, 34, 14),
          elim(12),
          cap('village', 'Far Village', 'روستای دور', 48, -36, 14),
        ],
        enemyCount: 28, allies: 6, difficulty: 1.05,
        loadout: ['kar98k', 'mp40', 'luger'], reserve: { kar98k: 75, mp40: 192 },
        planes: [{ type: 'il2', enemy: true, every: 62, first: 46, bombs: 2 }],
      },
      {
        id: '2-2', title: { en: 'Vyazma Pocket', fa: 'محاصرهٔ ویازما' },
        date: { en: '14 October 1941 · 16:40', fa: '۲۲ مهر ۱۳۲۰ · ۱۶:۴۰' },
        location: { en: 'Vyazma Crossroads', fa: 'چهارراه ویازما' },
        brief: {
          en: 'We hold the crossroads while the columns close the pocket. Dig in behind the sandbags and hold the sector. The enemy will come in waves, with armour support. Do not lose the crossroads.',
          fa: 'ما چهارراه را نگه می‌داریم تا ستون‌ها حلقهٔ محاصره را ببندند. پشت سنگرها سنگر بگیرید و منطقه را حفظ کنید. دشمن موج‌موج با پشتیبانی زرهی می‌آید. چهارراه را از دست ندهید.',
        },
        biome: 'autumn', style: 'rural', seed: 2204, hour: 16.4, timeFlow: 0.003,
        weather: [{ t: 0, type: 'rain' }, { t: 80, type: 'storm' }],
        playerStart: [0, 116],
        villages: [[0, 30], [-34, 48], [36, 54]],
        objectives: [
          cap('vyazma', 'Vyazma Crossroads', 'چهارراه ویازما', 0, 30, 14),
          hold('vyazma_hold', 'Hold Vyazma', 'دفاع از ویازما', 0, 30, 16, 95),
        ],
        enemyCount: 26, allies: 7, difficulty: 1.08,
        waves: { interval: 7.4, count: 4, tanks: 1, tankAt: 50 },
        loadout: ['kar98k', 'mp40', 'luger', 'panzerfaust'], reserve: { panzerfaust: 2, mp40: 224, kar98k: 80 },
        planes: [{ type: 'il2', enemy: true, every: 70, first: 50, bombs: 2 }],
      },
    ],
  },
  {
    id: 'stalingrad', num: 'III', years: '1942–43',
    title: { en: 'STALINGRAD', fa: 'استالینگراد' },
    subtitle: { en: 'Winter 1942–43 · The city of ruins', fa: 'زمستان ۱۹۴۲–۴۳ · شهر ویرانه‌ها' },
    missions: [
      {
        id: '3-1', title: { en: 'City of Ruins', fa: 'شهر ویرانه‌ها' },
        date: { en: '18 December 1942 · 15:20', fa: '۲۷ آذر ۱۳۲۱ · ۱۵:۲۰' },
        location: { en: 'Stalingrad, Volga Bank', fa: 'استالینگراد، ساحل ولگا' },
        brief: {
          en: 'Snow covers the rubble. Three strongpoints block our advance to the Volga: the bank, the square and the mill. Take them one by one. Snipers hide in the ruins — keep moving and use cover.',
          fa: 'برف روی آوارها نشسته. سه نقطهٔ مقاومت جلوی پیشروی ما به سوی ولگا را بسته‌اند: ساحل، میدان و آسیاب. آن‌ها را یکی‌یکی تصرف کنید. تک‌تیراندازها در ویرانه‌ها پنهان‌اند — حرکت کنید و از سنگر استفاده کنید.',
        },
        biome: 'winter', style: 'urban', seed: 3105, hour: 15.2, timeFlow: 0.003,
        weather: [{ t: 0, type: 'snow' }, { t: 140, type: 'blizzard' }],
        playerStart: [0, 120],
        villages: [[-62, 46], [0, 8], [62, -46], [-62, -36], [62, 44]],
        objectives: [
          cap('volga', 'Volga Bank', 'ساحل ولگا', -62, 46, 15),
          cap('square', 'Red Square', 'میدان سرخ', 0, 8, 15),
          cap('mill', 'The Mill', 'آسیاب', 62, -46, 15),
        ],
        enemyCount: 32, allies: 6, difficulty: 1.12,
        loadout: ['kar98k', 'stg44', 'luger', 'panzerfaust'], reserve: { panzerfaust: 2 },
        planes: [{ type: 'il2', enemy: true, every: 68, first: 50, bombs: 2 }],
      },
      {
        id: '3-2', title: { en: 'The Red Factory', fa: 'کارخانهٔ سرخ' },
        date: { en: '5 January 1943 · 21:40', fa: '۱۵ دی ۱۳۲۱ · ۲۱:۴۰' },
        location: { en: 'Red October Factory District', fa: 'منطقهٔ کارخانهٔ اکتبر سرخ' },
        brief: {
          en: 'Night. Blizzard. We seized the factory yard this evening, now we must hold it until the relief column arrives. Flares and fire light the snow. Behind you is the Volga — there is nowhere to retreat.',
          fa: 'شب است. کولاک. امشب محوطهٔ کارخانه را گرفتیم و حالا باید تا رسیدن ستون امدادی آن را نگه داریم. منورها و آتش برف را روشن می‌کنند. پشت سر شما ولگاست — جایی برای عقب‌نشینی نیست.',
        },
        biome: 'winter', style: 'urban', seed: 3206, hour: 21.6, timeFlow: 0.002,
        weather: [{ t: 0, type: 'blizzard' }, { t: 110, type: 'snow' }],
        playerStart: [0, 118],
        villages: [[0, 34], [-46, 40], [48, 42], [-40, -26], [44, -24]],
        objectives: [
          cap('works', 'Factory Yard', 'محوطهٔ کارخانه', 0, 34, 16),
          hold('works_hold', 'Hold the Factory', 'دفاع از کارخانه', 0, 34, 17, 120),
        ],
        enemyCount: 30, allies: 7, difficulty: 1.16,
        waves: { interval: 7.0, count: 5, tanks: 1, tankAt: 45 },
        loadout: ['kar98k', 'stg44', 'luger', 'panzerfaust'], reserve: { panzerfaust: 3, stg44: 210 },
        planes: [{ type: 'il2', enemy: true, every: 74, first: 58, bombs: 2 }],
      },
    ],
  },
  {
    id: 'kursk', num: 'IV', years: '1943',
    title: { en: 'KURSK', fa: 'کورسک' },
    subtitle: { en: 'July 1943 · The steel wall', fa: 'ژوئیهٔ ۱۹۴۳ · دیوار فولاد' },
    missions: [
      {
        id: '4-1', title: { en: 'Steel Wall', fa: 'دیوار فولاد' },
        date: { en: '8 July 1943 · 06:20', fa: '۱۷ تیر ۱۳۲۲ · ۰۶:۲۰' },
        location: { en: 'Hill 252, Kursk Salient', fa: 'تپهٔ ۲۵۲، برآمدگی کورسک' },
        brief: {
          en: 'T-34s are rolling across the steppe toward Hill 252. Use the Panzerfaust and grenades. Get close, hit the side, then take the hill. Our Stukas will fly close support.',
          fa: 'تانک‌های تی-۳۴ در استپ به سوی تپهٔ ۲۵۲ می‌آیند. از پانزرفاوست و نارنجک استفاده کنید. نزدیک شوید، به پهلو بزنید و سپس تپه را تصرف کنید. اشتوکاهای ما پشتیبانی نزدیک خواهند داد.',
        },
        biome: 'steppe', style: 'rural', seed: 4107, hour: 6.4, timeFlow: 0.004,
        weather: [{ t: 0, type: 'clear' }, { t: 150, type: 'cloudy' }],
        playerStart: [0, 120],
        villages: [[20, 4], [62, -30], [-40, 50]],
        objectives: [
          destroy(2, [[54, -40], [74, -14]]),
          cap('hill', 'Hill 252', 'تپهٔ ۲۵۲', 20, 4, 14),
        ],
        enemyCount: 24, allies: 7, difficulty: 1.18,
        loadout: ['kar98k', 'stg44', 'luger', 'panzerfaust'], reserve: { panzerfaust: 3, stg44: 180 },
        planes: [
          { type: 'il2', enemy: true, every: 62, first: 44, bombs: 2 },
          { type: 'stuka', enemy: false, every: 85, first: 28, bombs: 2 },
        ],
      },
      {
        id: '4-2', title: { en: 'Prokhorovka', fa: 'پروخوروفکا' },
        date: { en: '12 July 1943 · 12:50', fa: '۲۱ تیر ۱۳۲۲ · ۱۲:۵۰' },
        location: { en: 'Prokhorovka Railway Siding', fa: 'ایستگاه پروخوروفکا' },
        brief: {
          en: 'The largest tank battle of the war is raging here. Three T-34 groups are pushing through the smoke. Destroy them and thin out the infantry. The ground is black with burning armour.',
          fa: 'بزرگ‌ترین نبرد زرهی جنگ همین‌جا در جریان است. سه گروه تی-۳۴ از میان دود پیش می‌آیند. آن‌ها را نابود کنید و پیاده‌نظام را کم کنید. زمین از زره‌های سوخته سیاه شده است.',
        },
        biome: 'steppe', style: 'rural', seed: 4208, hour: 12.8, timeFlow: 0.004,
        weather: [{ t: 0, type: 'clear' }, { t: 110, type: 'smoke' }],
        playerStart: [0, 122],
        villages: [[0, -20], [-60, -20], [60, -20], [0, 56]],
        objectives: [
          destroy(3, [[-52, -34], [0, -62], [56, -40]]),
          elim(14),
        ],
        enemyCount: 28, allies: 8, difficulty: 1.25,
        loadout: ['kar98k', 'stg44', 'luger', 'panzerfaust'], reserve: { panzerfaust: 4, stg44: 210 },
        planes: [
          { type: 'il2', enemy: true, every: 58, first: 40, bombs: 2 },
          { type: 'stuka', enemy: false, every: 78, first: 66, bombs: 3, target: 'tanks' },
        ],
      },
    ],
  },
  {
    id: 'bagration', num: 'V', years: '1944',
    title: { en: 'BAGRATION', fa: 'باگراتیون' },
    subtitle: { en: 'June 1944 · The forest front', fa: 'ژوئن ۱۹۴۴ · جبههٔ جنگل' },
    missions: [
      {
        id: '5-1', title: { en: 'Forest Ambush', fa: 'کمین جنگل' },
        date: { en: '23 June 1944 · 04:45', fa: '۳ تیر ۱۳۲۳ · ۰۴:۴۵' },
        location: { en: 'Forest Road East of Orsha', fa: 'جادهٔ جنگلی شرق اورشا' },
        brief: {
          en: 'The enemy offensive has begun. Our rearguard is strung out along the forest road. Ambush the advancing infantry, then hold the road while the columns withdraw. The forest is thick — they will come close.',
          fa: 'حملهٔ دشمن آغاز شده است. نیروی عقب‌دار ما در امتداد جادهٔ جنگلی پخش شده. کمین کنید و پیاده‌نظام پیشرو را بزنید، سپس تا عقب‌نشینی ستون‌ها جاده را نگه دارید. جنگل انبوه است — از نزدیک می‌آیند.',
        },
        biome: 'forest', style: 'forest', seed: 5109, hour: 4.9, timeFlow: 0.005,
        weather: [{ t: 0, type: 'fog' }, { t: 80, type: 'rain' }, { t: 190, type: 'storm' }],
        playerStart: [0, 120],
        villages: [[0, 26], [-44, 58], [42, 62]],
        objectives: [
          elim(18),
          hold('road', 'Forest Road', 'جادهٔ جنگلی', 0, 26, 15, 80),
        ],
        enemyCount: 30, allies: 7, difficulty: 1.25,
        waves: { interval: 6.6, count: 5, tanks: 1, tankAt: 34 },
        loadout: ['kar98k', 'stg44', 'luger', 'panzerfaust'], reserve: { panzerfaust: 3, stg44: 240, kar98k: 90 },
        planes: [{ type: 'il2', enemy: true, every: 64, first: 52, bombs: 2 }],
      },
      {
        id: '5-2', title: { en: 'The Minsk Road', fa: 'جادهٔ مینسک' },
        date: { en: '29 June 1944 · 11:40', fa: '۹ تیر ۱۳۲۳ · ۱۱:۴۰' },
        location: { en: 'Berezino, Minsk Highway', fa: 'برزینو، بزرگراه مینسک' },
        brief: {
          en: 'The highway is our only way out. Take the village, destroy the tanks blocking the crossing and hold the river crossing until the last column has passed.',
          fa: 'بزرگراه تنها راه خروج ماست. روستا را بگیرید، تانک‌هایی را که گذرگاه را بسته‌اند نابود کنید و تا عبور آخرین ستون، گذرگاه رود را نگه دارید.',
        },
        biome: 'forest', style: 'forest', seed: 5210, hour: 11.6, timeFlow: 0.004,
        weather: [{ t: 0, type: 'rain' }, { t: 95, type: 'storm' }],
        playerStart: [0, 120],
        villages: [[-46, 40], [40, -36], [0, 0], [-58, -30], [62, 44]],
        objectives: [
          cap('village', 'Berezino', 'برزینو', -46, 40, 14),
          destroy(2, [[10, 0], [50, -10]]),
          cap('crossing', 'River Crossing', 'گذرگاه رود', 40, -36, 14),
        ],
        enemyCount: 28, allies: 8, difficulty: 1.3,
        loadout: ['kar98k', 'stg44', 'luger', 'panzerfaust'], reserve: { panzerfaust: 3, stg44: 240 },
        planes: [
          { type: 'il2', enemy: true, every: 60, first: 44, bombs: 2 },
          { type: 'stuka', enemy: false, every: 90, first: 70, bombs: 2 },
        ],
      },
    ],
  },
  {
    id: 'berlin', num: 'VI', years: '1945',
    title: { en: 'BERLIN', fa: 'برلین' },
    subtitle: { en: 'April–May 1945 · The final assault', fa: 'آوریل–مهٔ ۱۹۴۵ · آخرین یورش' },
    missions: [
      {
        id: '6-1', title: { en: 'Seelow Heights', fa: 'ارتفاعات زلو' },
        date: { en: '16 April 1945 · 17:30', fa: '۲۷ فروردین ۱۳۲۴ · ۱۷:۳۰' },
        location: { en: 'Seelow Heights, Oder Front', fa: 'ارتفاعات زلو، جبههٔ اودر' },
        brief: {
          en: 'The Oder front is collapsing. Seelow village and the heights beyond it are the last line before Berlin. Take the village, stop the tanks in the fields, then seize the heights. Smoke hangs over everything.',
          fa: 'جبههٔ اودر در حال فروپاشی است. روستای زلو و ارتفاعات پس از آن آخرین خط پیش از برلین‌اند. روستا را بگیرید، تانک‌ها را در دشت متوقف کنید و سپس ارتفاعات را تصرف کنید. دود همه‌جا را پوشانده است.',
        },
        biome: 'urban', style: 'urban', seed: 6111, hour: 17.6, timeFlow: 0.004,
        weather: [{ t: 0, type: 'smoke' }, { t: 130, type: 'cloudy' }],
        playerStart: [0, 120],
        villages: [[-42, 52], [24, -40], [52, -8], [0, 6], [-58, -26], [62, 52]],
        objectives: [
          cap('seelow', 'Seelow Village', 'روستای زلو', -42, 52, 14),
          destroy(1, [[52, -8]]),
          cap('heights', 'The Heights', 'ارتفاعات', 24, -40, 15),
        ],
        enemyCount: 32, allies: 8, difficulty: 1.35,
        loadout: ['kar98k', 'stg44', 'luger', 'panzerfaust'], reserve: { panzerfaust: 3, stg44: 240, kar98k: 90 },
        planes: [{ type: 'il2', enemy: true, every: 60, first: 42, bombs: 3 }],
      },
      {
        id: '6-2', title: { en: 'The Reichstag', fa: 'رایشتاگ' },
        date: { en: '30 April 1945 · 21:10', fa: '۱۰ اردیبهشت ۱۳۲۴ · ۲۱:۱۰' },
        location: { en: 'Königsplatz, Berlin', fa: 'میدان کونیگ، برلین' },
        brief: {
          en: 'The final fight. Cross Königsplatz and reach the government quarter. Then hold the ruins against everything they throw at us — waves of infantry, tanks and aircraft — until the relief force arrives. This is where it ends.',
          fa: 'نبرد نهایی. از میدان کونیگ بگذرید و به محلهٔ حکومتی برسید. سپس ویرانه‌ها را در برابر هر چه به سمت ما می‌فرستند — موج‌های پیاده‌نظام، تانک و هواپیما — تا رسیدن نیروی امدادی نگه دارید. این‌جا پایان همه‌چیز است.',
        },
        biome: 'urban', style: 'urban', seed: 6212, hour: 21.1, timeFlow: 0.002,
        weather: [{ t: 0, type: 'smoke' }, { t: 150, type: 'storm' }],
        playerStart: [0, 118],
        villages: [[0, 44], [0, 4], [-50, -12], [50, -12], [-40, 60], [42, 58]],
        objectives: [
          cap('square', 'Königsplatz', 'میدان کونیگ', 0, 44, 16),
          hold('reichstag', 'The Reichstag', 'رایشتاگ', 0, 4, 18, 140),
        ],
        enemyCount: 34, allies: 9, difficulty: 1.45,
        waves: { interval: 6.4, count: 6, tanks: 2, tankAt: 48, tankEvery: 55 },
        loadout: ['kar98k', 'stg44', 'luger', 'panzerfaust'], reserve: { panzerfaust: 4, stg44: 270, kar98k: 100, grenade: 6 },
        planes: [{ type: 'il2', enemy: true, every: 54, first: 36, bombs: 3 }],
      },
    ],
  },
];

// Flat list of missions in unlock order with chapter info
export const ALL_MISSIONS = [];
CHAPTERS.forEach((ch, ci) => {
  ch.missions.forEach((m, mi) => {
    m.chapterIndex = ci;
    m.missionIndex = mi;
    m.order = ALL_MISSIONS.length;
    ALL_MISSIONS.push(m);
  });
});

export function getMission(order) {
  return ALL_MISSIONS[Math.max(0, Math.min(ALL_MISSIONS.length - 1, order))];
}

export const RANKS = [
  { min: 0, key: 'rank_private' },
  { min: 1200, key: 'rank_corporal' },
  { min: 2800, key: 'rank_sergeant' },
  { min: 5000, key: 'rank_lieutenant' },
  { min: 8000, key: 'rank_captain' },
  { min: 12000, key: 'rank_major' },
];

export function rankForScore(score) {
  let r = RANKS[0];
  for (const x of RANKS) if (score >= x.min) r = x;
  return r.key;
}

export const WEATHER_ORDER = ['clear', 'cloudy', 'fog', 'rain', 'storm', 'snow', 'blizzard', 'smoke'];
