import { across, along, cap, shade, wall } from './calendarMotion'

// Keep the drafting grid, the plate and the raised days on the same projection.
const plane = 'matrix(1 -.1325 .293 .807 300 260)'
function Plate() {
  return (
    <>
      <g transform={plane} stroke="#b4c5df" fill="none">
        <g mask="url(#guideFalloff)">
          {Array.from({ length: 11 }, (_, i) => {
            const p = (i - 5) * 44 + 22
            return <path key={i} d={`M-340 ${p}h680M${p} -264v528`} />
          })}
        </g>
        {[-154, 154].map((x) =>
          [-110, 110].map((y) => (
            <path key={x + '-' + y} stroke="#819cc4" d={`M${x - 5} ${y}h10m-5 -5v10`} />
          )),
        )}
        <rect
          x="-140"
          y="-89"
          width="282"
          height="205"
          rx="21"
          fill="#254977"
          opacity=".23"
          filter="url(#guideShadow)"
          stroke="none"
        />
      </g>
      {[13, 7, 0].map((y, i) => (
        <g key={y} transform={'translate(0 ' + y + ')'}>
          <rect
            transform={plane}
            x="-146"
            y="-103"
            width="292"
            height="206"
            rx="20"
            fill={i === 2 ? 'url(#guideWhite)' : 'url(#guideEdge)'}
            stroke="#a7b9d0"
            strokeWidth="1.5"
          />
        </g>
      ))}
    </>
  )
}

function Folder() {
  return (
    <g transform="translate(300 268) skewY(-7.55)">
      <path
        d="M-134 0l-19-145q-2-16 14-16h77q8 0 14 6l13 12h125q14 0 16 14l18 158z"
        fill="url(#guideBlue)"
        stroke="#0c58c3"
        strokeWidth="2"
      />
      <path d="M-135 0l22 47q5 7 19 7h215l-17-162h-227z" fill="#074abe" />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${-124 + i * 13} ${-185 + i * 30}) skewX(${5 - i * 4})`}>
          <g className="guidePaper" style={{ animationDelay: i * 150 + 'ms' }}>
            <rect
              width="218"
              height="157"
              rx="12"
              fill="url(#guideWhite)"
              stroke="#9fb4d0"
              strokeWidth="1.6"
            />
            <path
              d="M17 16h24m11 0h52m12 0h22"
              stroke="#b7cce9"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <path d="M17 16h23" stroke="#478cff" strokeWidth="5" strokeLinecap="round" />
          </g>
        </g>
      ))}
      <g className="folderCover">
        <path
          d="M-116 36l15-108q2-14 16-14h234q14 0 12 15L144 42q-2 14-17 14H-98q-20 0-18-20Z"
          fill="url(#guideBlue)"
          stroke="#0856ce"
          strokeWidth="2"
        />
        <path
          d="M-113 36l15-107q2-12 14-12h232q12 0 10 12L141 41q-2 12-14 12H-98q-17 0-15-17Z"
          fill="none"
          stroke="white"
          strokeOpacity=".46"
          strokeWidth="1.4"
        />
        <g
          transform="translate(22 -15) skewX(-8)"
          stroke="white"
          strokeWidth="5.5"
          strokeLinecap="round"
        >
          <path className="lockLoop" d="M-13 -5v-11a13 13 0 0 1 26 0v11" fill="none" />
          <rect x="-22" y="-7" width="44" height="34" rx="8" fill="white" stroke="none" />
          <path d="M0 8v5" stroke="#1975f8" />
        </g>
      </g>
    </g>
  )
}

const heights = [
  [2, 8, 4, 1, 3, 6, 11],
  [7, 4, 2, 9, 14, 8, 4],
  [3, 1, 6, 4, 7, 11, 6],
  [4, 7, 2, 5, 9, 5, 1],
  [2, 4, 7, 3, 2, 4, 6],
]
function Days() {
  return (
    <g transform="translate(134 205) scale(2.54)">
      {heights.map((row, y) =>
        row.map((_, i) => {
          const x = row.length - i - 1
          const h = row[x]
          return (
            <g
              key={x}
              transform={`translate(${x * across[0] + y * along[0]} ${x * across[1] + y * along[1]})`}
            >
              <g className="guideDay" style={{ animationDelay: x * 97 + y * 65 + 'ms' }}>
                <path
                  d={wall(h)}
                  fill={h > 5 ? '#1160d9' : '#a5c4ed'}
                  stroke="white"
                  strokeWidth=".45"
                />
                <path d={shade(h)} fill="#234372" opacity=".18" />
                <path
                  d={cap}
                  transform={'translate(0 -' + h + ')'}
                  fill={h > 5 ? 'url(#guideBlue)' : h > 2 ? '#96c7ff' : '#ddecff'}
                  stroke="white"
                  strokeWidth=".6"
                />
              </g>
            </g>
          )
        }),
      )}
    </g>
  )
}

function ShareCard() {
  return (
    <>
      <g className="guideCard">
        <g transform={plane}>
          <rect
            x="-132"
            y="-91"
            width="264"
            height="182"
            rx="17"
            fill="url(#guideEdge)"
            stroke="#93acd2"
            strokeWidth="2"
          />
          <rect
            x="-134"
            y="-97"
            width="264"
            height="182"
            rx="17"
            fill="url(#guideWhite)"
            stroke="#a0b6d3"
            strokeWidth="1.5"
          />
          <path
            d="M-104 -73l8 8-8 8m14 0h12"
            fill="none"
            stroke="#1a76f8"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="4.5"
          />
          <path d="M-59 -65h57m13 0h19" stroke="#b8c9de" strokeWidth="6" strokeLinecap="round" />
          {[27, 42, 31, 55, 40, 71, 92, 62, 47, 68, 83, 54].map((h, i) => (
            <rect
              className="guideBar"
              key={i}
              x={-109 + i * 18}
              y={58 - h}
              width="13"
              height={h}
              rx="3"
              fill={i === 6 ? '#1276ff' : '#a1cbff'}
              style={{ animationDelay: 370 + i * 48 + 'ms' }}
            />
          ))}
        </g>
      </g>
      <g transform="translate(390 262)">
        <g className="shareKey">
          <g transform="translate(-60.75 -13.7) scale(7.145)">
            <path d={wall(2.52)} fill="#1052d1" stroke="#105ace" strokeWidth=".25" />
            <path d={shade(2.52)} fill="#103892" opacity=".4" />
          </g>
          <g transform="matrix(1 -.1325 .293 .807 0 0)">
            <rect
              x="-47"
              y="-47"
              width="94"
              height="94"
              rx="14"
              fill="url(#guideBlue)"
              stroke="#105ace"
              strokeWidth="2"
            />
            <rect
              x="-44"
              y="-44"
              width="88"
              height="88"
              rx="12"
              fill="none"
              stroke="white"
              strokeOpacity=".5"
            />
            <path
              d="M0 7v-30m-12 12 12-12 12 12M-19 4v12q0 5 5 5h28q5 0 5-5V4"
              fill="none"
              stroke="white"
              strokeWidth="5.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </g>
      </g>
    </>
  )
}

export function GuideArt({ step }: { step: number }) {
  return (
    <svg viewBox="0 0 600 440" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id="guideFade">
          <stop offset=".45" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <mask id="guideFalloff">
          <ellipse rx="318" ry="220" fill="url(#guideFade)" />
        </mask>
        <filter id="guideShadow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="10" />
        </filter>
        <linearGradient id="guideEdge">
          <stop stopColor="#e3ecf9" />
          <stop offset=".22" stopColor="#f3f7fe" />
          <stop offset="1" stopColor="#becde1" />
        </linearGradient>
        <linearGradient id="guideWhite" x2="0.3" y2="1">
          <stop stopColor="#f6faff" />
          <stop offset=".52" stopColor="white" />
          <stop offset="1" stopColor="#e6effa" />
        </linearGradient>
        <linearGradient id="guideBlue" x2=".37" y2="1">
          <stop stopColor="#359bff" />
          <stop offset=".55" stopColor="#1f7ffc" />
          <stop offset="1" stopColor="#0c60e8" />
        </linearGradient>
      </defs>
      <Plate />
      <g className="guideScene" key={step}>
        {step === 0 ? <Folder /> : step === 1 ? <Days /> : <ShareCard />}
      </g>
    </svg>
  )
}
