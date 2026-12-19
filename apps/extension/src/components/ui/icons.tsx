import type { SVGProps } from "react"

function iconPath(path: string) {
  return function Icon(props: SVGProps<SVGSVGElement>) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        {...props}
      >
        <path d={path} />
      </svg>
    )
  }
}

export const ChevronDownIcon = iconPath("m6 9 6 6 6-6")
export const ChevronUpIcon = iconPath("m18 15-6-6-6 6")
export const CheckIcon = iconPath("M20 6 9 17l-5-5")
