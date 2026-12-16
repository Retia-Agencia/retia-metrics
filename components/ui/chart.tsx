"use client"

import * as React from "react"
import * as RechartsPrimitive from "recharts"

import { cn } from "@/lib/utils"

const INITIAL_DIMENSION = { width: 320, height: 200 } as const

// Sin ChartConfig, ChartStyle ni los contenidos de tooltip y leyenda del registro: los tokens de Tinta ya cambian con
// el tema y components/graficas dibuja los suyos.
function ChartContainer({
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  children: React.ComponentProps<
    typeof RechartsPrimitive.ResponsiveContainer
  >["children"]
}) {
  return (
    <div
      data-slot="chart"
      className={cn(
        "flex justify-center text-xs [&_.recharts-brush-traveller_rect]:[rx:3px] [&_.recharts-brush>rect]:stroke-none [&_.recharts-brush>rect]:[rx:3px] [&_.recharts-cartesian-grid_line]:stroke-border [&_.recharts-curve.recharts-tooltip-cursor]:stroke-input [&_.recharts-layer]:outline-hidden [&_.recharts-surface]:rounded-md [&_.recharts-surface]:outline-hidden [&_.recharts-surface:focus-visible]:outline-2 [&_.recharts-surface:focus-visible]:outline-ring",
        className
      )}
      {...props}
    >
      <RechartsPrimitive.ResponsiveContainer
        initialDimension={INITIAL_DIMENSION}
      >
        {children}
      </RechartsPrimitive.ResponsiveContainer>
    </div>
  )
}

const ChartTooltip = RechartsPrimitive.Tooltip

export { ChartContainer, ChartTooltip }
