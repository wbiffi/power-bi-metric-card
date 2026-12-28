# Measure templates

DAX for the measures a card needs. Use only the ones the model is missing, and get approval before adding them.

Replace the names: `Fact` is the table with the numbers, `Amount` its column, `'Date'[Date]` the date table's key. The date table must be related to `Fact` and marked as the date table.

## First decide: flow or balance

| Kind | Examples | Big value |
|---|---|---|
| **Flow** | sales, costs, orders, visits | Total over the period, so it changes with the buttons |
| **Balance** | portfolio value, stock on hand, headcount | Value on the last day, so it stays the same for every period |

Adding up a balance over days gives a wrong number that looks believable. Ask if it isn't clear.

## Shared: period table and dates

The period table drives the measures only. Do not relate it to anything. Sort `Period` by `Sort Order`.

```dax
Period =
DATATABLE (
    "Period", STRING, "Sort Order", INTEGER,
    { { "1W", 1 }, { "1M", 2 }, { "3M", 3 }, { "1Y", 4 }, { "ALL", 5 } }
)
```

```dax
As Of Date = CALCULATE ( MAX ( Fact[Date] ), REMOVEFILTERS () )
```

Use the last date in the data, not `TODAY()`, so a late refresh doesn't show a drop to zero.

The start date differs by one day. A flow counts its first day; a balance starts from the closing value of the day before. For a balance, leave out the `+ 1` and use `AsOf - 7` for a week.

```dax
Period Start Date =
VAR AsOf = [As Of Date]
VAR FirstDay = CALCULATE ( MIN ( Fact[Date] ), REMOVEFILTERS () )
VAR RawStart =
    SWITCH (
        SELECTEDVALUE ( Period[Period], "ALL" ),
        "1W", AsOf - 6,
        "1M", EDATE ( AsOf, -1 ) + 1,
        "3M", EDATE ( AsOf, -3 ) + 1,
        "1Y", EDATE ( AsOf, -12 ) + 1,
        FirstDay
    )
RETURN
    MAX ( RawStart, FirstDay )
```

The names in `SWITCH` must match the period table exactly. A name that doesn't match falls through to ALL without an error.

## Flow

```dax
Total =
VAR StartDate = [Period Start Date]
VAR AsOf = [As Of Date]
RETURN
    CALCULATE (
        SUM ( Fact[Amount] ),
        REMOVEFILTERS ( 'Date' ),
        'Date'[Date] >= StartDate && 'Date'[Date] <= AsOf
    )
```

```dax
Total Last Year =
VAR StartDate = EDATE ( [Period Start Date], -12 )
VAR EndDate = EDATE ( [As Of Date], -12 )
VAR FirstDay = CALCULATE ( MIN ( Fact[Date] ), REMOVEFILTERS () )
RETURN
    IF (
        StartDate >= FirstDay,
        CALCULATE (
            SUM ( Fact[Amount] ),
            REMOVEFILTERS ( 'Date' ),
            'Date'[Date] >= StartDate && 'Date'[Date] <= EndDate
        )
    )
```

It is blank when last year isn't complete in the data. Comparing with half a year would show growth that isn't there.

```dax
Total Change = IF ( NOT ISBLANK ( [Total Last Year] ), [Total] - [Total Last Year] )
```

Running total for the line. For a target, use the same measure on the target table.

```dax
Total Line =
VAR D = MAX ( 'Date'[Date] )
VAR StartDate = [Period Start Date]
VAR AsOf = [As Of Date]
RETURN
    IF (
        D >= StartDate && D <= AsOf,
        CALCULATE (
            SUM ( Fact[Amount] ),
            REMOVEFILTERS ( 'Date' ),
            'Date'[Date] >= StartDate && 'Date'[Date] <= D
        )
    )
```

Last year's running total, lined up with this year's days, as a dotted line to compare with:

```dax
Total Last Year Line =
VAR D = MAX ( 'Date'[Date] )
VAR StartDate = [Period Start Date]
VAR AsOf = [As Of Date]
VAR HasLastYear = NOT ISBLANK ( [Total Last Year] )
RETURN
    IF (
        HasLastYear && D >= StartDate && D <= AsOf,
        CALCULATE (
            SUM ( Fact[Amount] ),
            REMOVEFILTERS ( 'Date' ),
            'Date'[Date] >= EDATE ( StartDate, -12 ) && 'Date'[Date] <= EDATE ( D, -12 )
        )
    )
```

Two running totals almost overlap over a long period, even when the gap matters. If the gap is the story, show it as the big value, or draw the gap itself as the line.

## Balance

```dax
Balance =
VAR AsOf = [As Of Date]
RETURN
    CALCULATE ( SUM ( Fact[Amount] ), REMOVEFILTERS ( 'Date' ), 'Date'[Date] = AsOf )
```

```dax
Balance at Start =
VAR StartDate = [Period Start Date]
RETURN
    CALCULATE ( SUM ( Fact[Amount] ), REMOVEFILTERS ( 'Date' ), 'Date'[Date] = StartDate )
```

```dax
Balance Change = [Balance] - [Balance at Start]
```

```dax
Balance Line =
VAR D = MAX ( 'Date'[Date] )
RETURN
    IF ( D >= [Period Start Date] && D <= [As Of Date], SUM ( Fact[Amount] ) )
```

If money or stock is added from outside, the change is not performance. Take the additions out first, or say in the text what the change includes.

## Change text

The card's second line. It returns finished text and is never blank.

```dax
Total Change Text =
VAR Change = [Total Change]
VAR Pct = DIVIDE ( Change, [Total Last Year] )
RETURN
    SWITCH (
        TRUE (),
        ISBLANK ( Change ), "No earlier period to compare",
        Change = 0, "No change vs last year",
        IF ( Change > 0, UNICHAR ( 9650 ), UNICHAR ( 9660 ) ) & " "
            & FORMAT ( Change, "+$#,0;-$#,0" )
            & " (" & FORMAT ( Pct, "+0.0%;-0.0%" ) & ") vs last year"
    )
```

`Total Change` is the measure for `sign`. The arrow shows the direction. The color shows good or bad: for costs, set `lowerIsBetter` on the card and leave the measures as they are.

## Check before building

Compare every period with numbers worked out outside the model, for example from the source file. Include the shortest period, ALL, and one where the change is negative.
