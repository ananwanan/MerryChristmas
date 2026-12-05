export const decorationThemes = ['Classic Christmas', 'Golden Elegance', 'Winter Wonderland', 'Colorful Christmas'] as const;
export type DecorationTheme = typeof decorationThemes[number];
export const lightAnimations = ['Static', 'Gentle Breathing', 'Twinkle', 'Wave', 'Lighting Sequence'] as const;
export type LightAnimation = typeof lightAnimations[number];

export const palettes: Record<DecorationTheme, { ornaments: number[]; bulbs: number[] }> = {
  'Classic Christmas': { ornaments: [0x920f27, 0xe2b774, 0xb9c5d2, 0x8a172b, 0x9e2433, 0xb92c40], bulbs: [0xffbe60, 0xffda9d, 0xffefd5, 0xff6865, 0xa4e8be, 0x9dcafe] },
  'Golden Elegance': { ornaments: [0xd4a569, 0xf5d8a2, 0xbfcad4, 0xe0c7a2, 0x816451, 0xc6a26e], bulbs: [0xffbd6c, 0xffd2a2, 0xffefd5] },
  'Winter Wonderland': { ornaments: [0x427eb1, 0xb6d5ed, 0xc7dce9, 0x879bc7, 0x47708f, 0x88b9d8], bulbs: [0x97c8ff, 0xd4eeff, 0xf0f9ff] },
  'Colorful Christmas': { ornaments: [0xa9213e, 0xdfac64, 0xbfc7db, 0x208064, 0x465eab, 0x97538e], bulbs: [0xffca76, 0xffe5b4, 0xf7878d, 0x84dec0, 0x8aaeff, 0xe8a4f0] },
};
