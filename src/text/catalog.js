const variable = [100, 200, 300, 400, 500, 600, 700, 800, 900]
const regularBold = [400, 700]
const lightBold = [300, 400, 700]

export const catalog = [
  {
    id: 'noto',
    name: 'Noto Sans KR',
    family: 'Noto Sans KR Variable',
    category: '한글 고딕',
    weights: variable,
    source: 'builtin',
  },
  {
    id: 'nunito',
    name: 'Nunito',
    family: 'Nunito Variable',
    category: '영문 고딕',
    weights: [...variable.slice(1), 1000],
    source: 'builtin',
  },
]

// Keep the catalog independent of the actual fonts. Only a chosen family and
// weight contacts Google Fonts, and the user's text never leaves the editor.
function group(category, entries) {
  for (const [family, name = family, weights = [400]] of entries)
    catalog.push({
      id: family.toLowerCase().replaceAll(' ', '-'),
      name,
      family,
      weights,
      category,
      source: 'web',
    })
}

group('한글 고딕', [
  ['Gothic A1', '고딕 A1', variable],
  ['Gowun Dodum', '고운돋움'],
  ['IBM Plex Sans KR', 'IBM Plex Sans KR', variable.slice(0, 7)],
  ['Nanum Gothic', '나눔고딕', [400, 700, 800]],
  ['Nanum Gothic Coding', '나눔고딕 코딩', regularBold],
  ['Orbit', '오르빗'],
  ['Sunflower', '해바라기', [300, 500, 700]],
])
group('한글 명조', [
  ['Gowun Batang', '고운바탕', regularBold],
  ['Hahmlet', '함렛', variable],
  ['Nanum Myeongjo', '나눔명조', [400, 700, 800]],
  ['Noto Serif KR', 'Noto Serif KR', variable.slice(1)],
  ['Song Myung', '송명'],
])
group('손글씨', [
  ['Cute Font', '귀여운 글씨'],
  ['Dokdo', '독도'],
  ['East Sea Dokdo', '동해 독도'],
  ['Gaegu', '개구쟁이', lightBold],
  ['Gamja Flower', '감자꽃'],
  ['Hi Melody', '하이 멜로디'],
  ['Nanum Brush Script', '나눔손글씨 붓'],
  ['Nanum Pen Script', '나눔손글씨 펜'],
  ['Poor Story', '푸어스토리'],
  ['Single Day', '싱글데이'],
  ['Yeon Sung', '연성'],
])
group('제목·장식', [
  ['Bagel Fat One', '베이글 팻 원'],
  ['Black And White Picture', '흑백사진'],
  ['Black Han Sans', '검은고딕'],
  ['Do Hyeon', '도현'],
  ['Dongle', '동글', lightBold],
  ['Gasoek One', '가석 원'],
  ['Gugi', '구기'],
  ['Jua', '주아'],
  ['Kirang Haerang', '기랑해랑'],
  ['Moirai One', '모이라이 원'],
  ['Stylish', '스타일리시'],
])
group('영문 고딕', [
  ['Bebas Neue'],
  ['Inter', 'Inter', variable],
  ['Montserrat', 'Montserrat', variable],
  ['Oswald', 'Oswald', variable.slice(1, 7)],
  ['Poppins', 'Poppins', variable],
  ['Quicksand', 'Quicksand', variable.slice(2, 7)],
  ['Raleway', 'Raleway', variable],
  ['Roboto Mono', 'Roboto Mono', variable.slice(0, 7)],
  ['Space Grotesk', 'Space Grotesk', variable.slice(2, 7)],
])
group('영문 세리프', [
  ['Cinzel', 'Cinzel', variable.slice(3)],
  ['Cormorant Garamond', 'Cormorant Garamond', variable.slice(2, 7)],
  ['DM Serif Display'],
  ['Lora', 'Lora', variable.slice(3, 7)],
  ['Playfair Display', 'Playfair Display', variable.slice(3)],
  ['Spectral', 'Spectral', variable.slice(1, 8)],
])
group('영문 장식', [
  ['Anton'],
  ['Bangers'],
  ['Bungee'],
  ['Caveat', 'Caveat', variable.slice(3, 7)],
  ['Dancing Script', 'Dancing Script', variable.slice(3, 7)],
  ['Fredoka', 'Fredoka', variable.slice(2, 7)],
  ['Lobster'],
  ['Monoton'],
  ['Pacifico'],
  ['Permanent Marker'],
  ['Press Start 2P'],
  ['Righteous'],
  ['Rubik Mono One'],
  ['Sacramento'],
])
