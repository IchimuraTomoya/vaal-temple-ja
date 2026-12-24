function room(name, description, tiers = [{}], links = [], upgrades = []) {
  return { name, max: tiers.length, description, tiers, links, upgrades }
}

export const biomes = ['Water', 'Mountain', 'Grass', 'Forest', 'Swamp', 'Desert']
// biomes の値は部屋IDとして使われるため、表示名はこのマップで変換する
export const biomeNames = {
  Water: '水',
  Mountain: '山',
  Grass: '草原',
  Forest: '森',
  Swamp: '沼',
  Desert: '砂漠',
}
export const rooms = {
  path: room('通路', '近くの部屋同士をつなぐ。配置前に出口を確認すること。'),
  garrison: room(
    '兵舎',
    'モンスターパックを追加する。スパイマスターの隣に置くと軍団の兵舎に、合成肉の研究所の隣に置くと超越の兵舎になる。',
    [
      { packs: 8 },
      { packs: 12, normalEffect: 10 },
      { packs: 16, normalEffect: 15 },
      { packs: 20, normalEffect: 18 },
    ],
    ['commander', 'armoury', 'spymaster', 'synth'],
    ['commander', 'armoury'],
  ),
  commander: room(
    '司令官',
    'レアモンスターを強化し、ドロップを改善する。兵舎や超越の兵舎を2〜3個隣接させるとティアが上がる。',
    [{ rareEffect: 10 }, { rareEffect: 25 }, { rareEffect: 35 }, { rareEffect: 40 }],
    ['garrison', 'transcendent'],
    ['garrison', 'transcendent'],
  ),
  armoury: room(
    '装備庫',
    'ヒューマノイドモンスターを強化し、兵舎と軍団の兵舎をアップグレードする。',
    [{ humanoidEffect: 10 }, { humanoidEffect: 25 }, { humanoidEffect: 35 }, { humanoidEffect: 40 }],
    ['garrison', 'legion', 'smithy', 'alchemy'],
    ['smithy', 'alchemy'],
  ),
  smithy: room(
    '鍛冶場',
    '宝箱のレアリティを上げる。ティアIII・IVでは売る用のヴァール注入器を入手できる。ティアIVのボスは追加ドロップがある。ここでのクラフトは穢れるリスクがある。',
    [{ chestRarity: 15 }, { chestRarity: 30 }, { chestRarity: 45 }, { chestRarity: 50 }],
    ['armoury', 'golem'],
    ['golem'],
  ),
  spymaster: room(
    'スパイマスター',
    '発電機、両研究所、肉の外科手術室、超越の兵舎を強化する。兵舎を軍団の兵舎に変換する。',
    [{ spyEffect: 8 }, { spyEffect: 15 }, { spyEffect: 22 }, { spyEffect: 25 }],
    ['garrison', 'legion'],
  ),
  legion: room(
    '軍団の兵舎',
    'レアモンスターを追加する。スパイマスターに隣接した兵舎はティアIIの軍団の兵舎になる。司令官には接続できない。',
    [{}, { rare: 25 }, { rare: 35 }, { rare: 40 }],
    ['armoury', 'spymaster', 'synth'],
    ['armoury'],
  ),
  synth: room(
    '合成肉の研究所',
    'モンスターからの経験値を増やし、隣接する兵舎を超越の兵舎に変換する。',
    [{ experience: 10 }, { experience: 20 }, { experience: 30 }, { experience: 35 }],
    ['garrison', 'legion', 'transcendent', 'surgeon'],
    ['surgeon'],
  ),
  transcendent: room(
    '超越の兵舎',
    'マジックモンスターを追加する。合成肉の研究所に隣接した兵舎はティアIIの超越の兵舎になる。司令官のアップグレードに役立つ。',
    [{}, { magic: 25 }, { magic: 35 }, { magic: 40 }],
    ['synth', 'commander'],
  ),
  surgeon: room(
    '肉の外科手術室',
    'ユニークモンスターを強化する。隣接する合成肉の研究所の最高ティアに合わせる。',
    [{ uniqueEffect: 10 }, { uniqueEffect: 20 }, { uniqueEffect: 30 }, { uniqueEffect: 35 }],
    ['synth'],
    ['synth'],
  ),
  golem: room(
    'ゴーレム作業所',
    '兵舎、司令官、装備庫、鍛冶場、軍団の兵舎を強化する。',
    [{ golemEffect: 8 }, { golemEffect: 15 }, { golemEffect: 22 }, { golemEffect: 25 }],
    ['smithy'],
  ),
  alchemy: room(
    '錬金術研究所',
    'モンスターがよりレアなアイテムを落とす。ティアIIIでゴールドが追加される。ティアIVのボスはソウルコアを追加ドロップするが、戦闘で研究所を失うこともある。',
    [{ rarity: 10 }, { rarity: 25 }, { rarity: 35, gold: 50 }, { rarity: 40, gold: 60 }],
    ['armoury', 'thaumaturge'],
    ['thaumaturge'],
  ),
  thaumaturge: room(
    'ソーマタジーの広間',
    '穢れの間、宝物庫、生贄の間を強化する。隣接する生贄の間のティアに合わせる。',
    [{ thaumEffect: 8 }, { thaumEffect: 15 }, { thaumEffect: 22 }, { thaumEffect: 25 }],
    ['alchemy', 'corruption', 'sacrifice', 'generator'],
    ['sacrifice'],
  ),
  corruption: room(
    '穢れの間',
    'レアモンスターが追加モッドを得る確率を与える。穢れの祭壇がある。',
    [{ rareMods: 10 }, { rareMods: 25 }, { rareMods: 35 }, { rareMods: 40 }],
    ['thaumaturge', 'sacrifice'],
    ['thaumaturge', 'sacrifice'],
  ),
  sacrifice: room(
    '生贄の間',
    'レア宝箱を追加する。生贄の部屋カードでティアを上げる。',
    [{ rareChests: 15 }, { rareChests: 30 }, { rareChests: 45 }, { rareChests: 50 }],
    ['generator', 'thaumaturge', 'corruption'],
  ),
  generator: room(
    '発電機',
    'コンストラクトを強化する。接続された通路が近くの鍛冶場、ゴーレム作業所、合成肉の研究所、超越の兵舎へ電力を運ぶ。',
    [{ constructEffect: 10 }, { constructEffect: 25 }, { constructEffect: 35 }, { constructEffect: 40 }],
    ['thaumaturge', 'sacrifice'],
    ['thaumaturge', 'sacrifice'],
  ),
  vault: room(
    '宝物庫',
    'モンスターのアイテムレアリティを追加する。近くの部屋で宝箱が決まる。中央の宝物庫を開けると部屋を失う。',
    [{ rarity: 25 }],
  ),
  sacrificial: room('生贄の部屋', '対象の部屋を取り除き、生贄の間をアップグレードする。'),
  architect: room('アーキテクトの広間', 'アーキテクトを倒すと、制限付き部屋用のコンソールが使えるようになる。'),
  access: room(
    '王家の連絡通路',
    '儀式を完了するとE1のアツィーリの扉が開く。E1にも到達できる場合のみ接続すること。',
  ),
  reward: room(
    '現在の宝物庫',
    'キシャラの宝物庫にはカレンシー宝箱がある。到達できたらすぐに回収すること。',
  ),
  gems: room('リネージュジェムの宝物庫', '崇敬の宝物庫にはリネージュサポートジェムがある。'),
  augments: room('オーグメント宝物庫', 'ジクアニの宝物庫にはルーンキャッシュがある。'),
  tablets: room('石板の宝物庫', '石板研究の宝物庫では石板を穢れさせることができる。'),
  uniques: room('ユニークの宝物庫', 'カードに表示されたユニークアイテムが入っている。'),
  extraction: room('抽出の間', 'アイテムを破壊して、ソケットしたオーグメントを回収する。'),
  ...Object.fromEntries(
    biomes.map((biome) => [
      biome,
      room('テラフォーミング · ' + biomeNames[biome], '寺院が' + biomeNames[biome] + 'エリアとして扱われる。'),
    ]),
  ),
}

export const restricted = [
  'access',
  'reward',
  'gems',
  'augments',
  'tablets',
  'uniques',
  'extraction',
  ...biomes,
]
export const offered = Object.keys(rooms).filter(
  (id) => !restricted.includes(id) && !['legion', 'transcendent', 'architect', 'sacrificial'].includes(id),
)
export const medallionRooms = offered.filter((id) => id !== 'path' && id !== 'sacrifice')
