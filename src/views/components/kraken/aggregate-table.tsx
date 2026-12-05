import Big from 'big.js'
import { ChevronDownIcon, ChevronLeftIcon,ChevronRightIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell,TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'

import type { AggregationsResponse } from '../../../types/api'
import type { MarketRow } from '../../../types/db'
import { asDecimal, asLocalTimestamp,asNumber } from '../../../utils/format'
import { asCount } from '../lib/filter-options'

// The four amounts a run is totalled by, each of which a quote and the converted
// totals carry as a string.
type AmountKey = 'volume' | 'cost' | 'fee' | 'netCost' | 'price'

const sideColours: Record<string, string> = {
   buy: 'bg-emerald-600/10 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
   sell: 'bg-rose-600/10 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300'
}

const PRICE_HINT = 'Volume-weighted average price, fees included: a buy\'s fee adds to what it paid, and a sell\'s comes off what it received.'

const decimalsIn = (value: string) => (String(value).split('.')[1] ?? '').length

const decimalsOf = (values: string[], minimum: number) => Math.max(minimum, ...values.map(decimalsIn))

const asAmount = (value: string, decimals = decimalsIn(value)) => asDecimal(Number(value), decimals)

export default function AggregateTable({
   groups, market, scope, targetQuote, hasTrades, onPageChange
}: {
   groups?: AggregationsResponse
   market?: MarketRow | null
   scope: string
   targetQuote: string
   hasTrades?: boolean
   onPageChange: (page: number) => void
}) {

   const [expanded, setExpanded] = useState(() => new Set<string>())

   const toggle = (groupKey: string) => setExpanded(current => {
      const next = new Set(current)
      if (next.has(groupKey)) {
         next.delete(groupKey)
      } else {
         next.add(groupKey)
      }
      return next
   })

   if (!market) {
      return (
         <p className="text-sm text-muted-foreground">
            Pick a trading pair to fold its trades into runs of buying and selling.
         </p>
      )
   }

   if (!groups) {
      return null
   }

   const { rows, total, page, pageSize, ratesPending } = groups

   if (rows.length === 0) {
      return hasTrades
         ? <p className="text-sm text-muted-foreground">No trades for {scope} in this range.</p>
         : <p className="text-sm text-muted-foreground">
            No trades yet. <Link to="/kraken/ledger" className="underline underline-offset-4">Sync your ledger</Link> to
            fetch your trade history.
         </p>
   }

   const firstRow = page * pageSize + 1
   const lastRow = Math.min(total, (page + 1) * pageSize)

   return (
      <div className="space-y-3">
         <Table className="tabular-nums">
            <TableHeader>
               <TableRow>
                  <TableHead />
                  <TableHead />
                  <TableHead />
                  <TableHead />
                  <TableHead className="text-right">Volume</TableHead>
                  <TableHead className="text-right">
                     <span className="cursor-help underline decoration-dotted underline-offset-2" title={PRICE_HINT}>Average price</span>
                  </TableHead>
                  <TableHead className="text-right">Cost</TableHead>
                  <TableHead className="text-right">Fee</TableHead>
               </TableRow>
            </TableHeader>
            <TableBody>
               {rows.map(group => {

                  const isExpanded = expanded.has(group.groupKey)
                  const totals = group.totals

                  const [onlyQuote] = group.quotes
                  const exact = group.quotes.length === 1 && onlyQuote?.quoteAsset === targetQuote
                     ? onlyQuote
                     : null

                  const excluded = totals.unconverted
                  const pending = !exact && ratesPending && excluded.length > 0
                  const unpriced = !exact && Big(totals.volume).eq(0)

                  const excludedVolume = excluded
                     .reduce((total, left) => total.plus(left.volume), Big(0))
                     .toFixed()

                  const title = exact ? undefined : [
                     group.quotes.map(quote => `${quote.cost} ${quote.quoteAsset}`).join(' + '),
                     totals.converted ? `converted to ${targetQuote} at the rate of each order's day` : null,
                     excluded.length > 0
                        ? `no rate to convert ${excluded.map(left => left.quoteAsset).join(', ')} to ${targetQuote}, leaving out ${excludedVolume} ${group.baseAsset}`
                        : null
                  ].filter(Boolean).join(' — ')

                  const amount = (key: AmountKey) => {
                     if (exact) {
                        return asAmount(exact[key])
                     }
                     if (pending) {
                        return '…'
                     }
                     // price is the one that can come back null, and it does so exactly
                     // when there was no volume to divide by.
                     const value = totals[key]
                     if (unpriced || value === null) {
                        return '—'
                     }
                     const decimals = decimalsOf(group.quotes.map(quote => quote[key]), 2)
                     return `≈ ${asAmount(Big(value).toFixed(decimals), decimals)}`
                  }

                  return [
                     <TableRow key={group.groupKey}>
                        <TableCell className="whitespace-nowrap">
                           <button
                              type="button"
                              className="flex items-center gap-1 hover:text-foreground"
                              aria-expanded={isExpanded}
                              onClick={() => toggle(group.groupKey)}>
                              {isExpanded
                                 ? <ChevronDownIcon className="size-3.5 shrink-0" />
                                 : <ChevronRightIcon className="size-3.5 shrink-0" />}
                              <span>
                                 {asLocalTimestamp(group.startTime)}
                                 {group.endTime !== group.startTime && ` → ${asLocalTimestamp(group.endTime)}`}
                              </span>
                           </button>
                        </TableCell>
                        <TableCell>
                           <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <Badge className={cn(sideColours[group.direction])}>
                                 {group.direction || '—'}
                              </Badge>
                              {group.margin && <Badge variant="outline">margin</Badge>}
                           </div>
                        </TableCell>
                        <TableCell>
                           <div className="flex flex-wrap gap-1">
                              {group.pairs.map(pair =>
                                 <Badge key={pair} variant="outline">{pair}</Badge>)}
                           </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                           <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              {asCount(group.orderCount, 'order')}
                              {group.tradeCount > group.orderCount &&
                                 <Badge variant="outline">
                                    {group.tradeCount} trades
                                 </Badge>}
                           </div>
                        </TableCell>
                        <TableCell
                           className="text-right whitespace-nowrap"
                           title={excluded.length > 0 ? title : `${group.volume} ${group.baseAsset}`}>
                           {asAmount(group.volume)} <span className="text-muted-foreground">{group.baseAsset}</span>
                        </TableCell>
                        <TableCell
                           className="text-right whitespace-nowrap"
                           title={exact ? `${exact.price} including fee` : title}>
                           {amount('price')}
                        </TableCell>
                        <TableCell
                           className="text-right whitespace-nowrap"
                           title={exact ? `${exact.cost}, ${exact.netCost} including fee` : title}>
                           {amount('cost')}
                        </TableCell>
                        <TableCell
                           className="text-right whitespace-nowrap text-muted-foreground"
                           title={exact ? exact.fee : title}>
                           {amount('fee')}
                        </TableCell>
                     </TableRow>,

                     ...(isExpanded ? group.orders.map(order =>
                        <TableRow key={`${group.groupKey} ${order.orderKey}`} className="text-muted-foreground">
                           <TableCell className="whitespace-nowrap pl-[1.4rem] text-xs">
                              {asLocalTimestamp(order.time)}
                           </TableCell>
                           <TableCell className="text-xs">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                 {order.ordertype || '—'}
                                 {order.margin && <Badge variant="outline">margin</Badge>}
                              </div>
                           </TableCell>
                           <TableCell className="whitespace-nowrap text-xs">{order.pair || '—'}</TableCell>
                           <TableCell>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                 <span className="font-mono text-xs">{order.orderId || '—'}</span>
                                 {order.tradeCount > 1 &&
                                    <Badge variant="outline" title={`Filled in ${order.tradeCount} trades`}>
                                       {order.tradeCount} trades
                                    </Badge>}
                              </div>
                           </TableCell>
                           <TableCell className="text-right text-xs" title={order.volume}>
                              {asAmount(order.volume)}
                           </TableCell>
                           <TableCell className="text-right text-xs" title={`${order.price} including fee`}>
                              {asAmount(order.price)}
                           </TableCell>
                           <TableCell
                              className="text-right text-xs"
                              title={`${order.cost}, ${order.netCost} including fee`}>
                              {asAmount(order.cost)} {order.quoteAsset}
                           </TableCell>
                           <TableCell className="text-right text-xs" title={order.fee}>
                              {asAmount(order.fee)}
                           </TableCell>
                        </TableRow>) : [])
                  ]
               })}
            </TableBody>
         </Table>

         <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
               Showing {asNumber(firstRow)}–{asNumber(lastRow)} of{' '}
               {asNumber(total)}
            </p>
            <div className="flex items-center gap-1">
               <Button
                  variant="ghost"
                  size="icon-sm"
                  type="button"
                  aria-label="Previous page"
                  disabled={page === 0}
                  onClick={() => onPageChange(page - 1)}>
                  <ChevronLeftIcon className="size-4" />
               </Button>
               <Button
                  variant="ghost"
                  size="icon-sm"
                  type="button"
                  aria-label="Next page"
                  disabled={lastRow >= total}
                  onClick={() => onPageChange(page + 1)}>
                  <ChevronRightIcon className="size-4" />
               </Button>
            </div>
         </div>
      </div>
   )
}
