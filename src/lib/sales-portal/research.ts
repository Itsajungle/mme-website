// Published research on joining radio and social advertising up. Each line is a finding as its
// publisher reported it, with the source to check it against. Nothing here is our own figure.

export interface ResearchPoint {
  figure: string;
  finding: string;
  source: string;
  url: string;
}

export const JOINED_UP_RESEARCH: ResearchPoint[] = [
  {
    figure: "31% and 57%",
    finding: "Campaigns joined up across channels were 31% more effective at building a brand, and 57% more effective when each piece was also shaped for its channel.",
    source: "Kantar Millward Brown, AdReaction: The Art of Integration, 2018",
    url: "https://www.newswire.ca/news-releases/more-than-half-of-marketers-miss-opportunity-to-boost-brand-effectiveness-by-57-by-not-getting-their-multichannel-campaigns-right-says-kantar-millward-brown-669514593.html",
  },
  {
    figure: "52%",
    finding: "People who heard a brand's radio advertising were 52% more likely to include that brand's name when browsing online.",
    source: "Radiocentre, Radio: The Online Multiplier",
    url: "https://www.radiocentre.org/research/radio-the-online-multiplier/",
  },
  {
    figure: "16%",
    finding: "Radio advertising lifted daily website visits by 16% on average, and strengthened the effect of paid search and paid social.",
    source: "Radiocentre, Radio: The Performance Multiplier, The Amplified Edit",
    url: "https://www.radiocentre.org/radio-amplifies-performance-campaigns-with-16-uplift-in-daily-web-sessions",
  },
];
