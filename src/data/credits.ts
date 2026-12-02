// Photos used under a licence that asks for credit (shown in Settings).
// Each was cropped square and scaled down for its card.
export interface PhotoCredit {
  // What it pictures in the game
  item: string
  title: string
  author: string
  licence: string
  licenceUrl: string
  source: string
}

const BY_SA_2 = { licence: 'CC BY-SA 2.0', licenceUrl: 'https://creativecommons.org/licenses/by-sa/2.0/' }

export const PHOTO_CREDITS: ReadonlyArray<PhotoCredit> = [
  {
    item: 'HMO bedsits',
    title: 'Elspeth Road, Clapham',
    author: 'Colin Smith',
    ...BY_SA_2,
    source: 'https://commons.wikimedia.org/wiki/File:Elspeth_Road,_Clapham_-_geograph.org.uk_-_1383550.jpg'
  },
  {
    item: 'Hospital car park',
    title: "Hospital visitors' pay and display car park in Banbury",
    author: 'Jaggery',
    ...BY_SA_2,
    source: "https://commons.wikimedia.org/wiki/File:Hospital_visitors'_pay_and_display_car_park_in_Banbury_-_geograph.org.uk_-_4236826.jpg"
  },
  {
    item: 'Luxury riverside towers',
    title: 'St George Wharf, Vauxhall Pier, Riverside Walk, Lambeth',
    author: 'Acabashi',
    licence: 'CC BY-SA 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    source: 'https://commons.wikimedia.org/wiki/File:St_George_Wharf_Vauxhall_Pier_Riverside_Walk_Lambeth_River_Thames_London_01.jpg'
  }
]
