# GreenScore

**What does a neighbourhood score actually tell you about an Irish address?**

Enter an address or Eircode to see a grade, a score out of 100 and six separate measures. The breakdown lets you see whether a result comes from nearby transport, walkable amenities or the wider area.

## Read the result

Check the location first. When a full Eircode cannot be resolved, the service can use the centre of its routing area. That can put the point some distance from the property.

| Measure | Weight | Source |
|---|---:|---|
| Walkability | 20% | OpenStreetMap via Overpass |
| Public transport | 20% | NTA timetable data |
| Housing age | 20% | CSO small area statistics |
| Flood exposure | 15% | OPW flood mapping |
| Air quality | 10% | EPA monitoring |
| Area deprivation | 15% | Pobal HP Index |

When a measure is unavailable, the service keeps the weights fixed and uses a fallback value. Check the degradation reasons and each factor before comparing two places. Area data cannot establish conditions at a specific property.

## How it runs

The [web page](public/index.html) requests `/api/score?eircode=...`. The [Vercel handler](api/score.js) and [Netlify function](netlify/functions/score.mjs) combine bundled datasets with live lookups. Serving the HTML alone will leave the scoring route unavailable.

To check the bundled data with Node.js from the repository root, run

```sh
npm ci
node scripts/verify-data.mjs
```

This checks local data files. For an end-to-end check, run the site with its serverless functions, search for a place and inspect the resolved address, individual factors and source warnings. See the [Netlify configuration](netlify.toml) for the function routing.

## Licence

MIT
