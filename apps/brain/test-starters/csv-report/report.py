import csv


def load_sales(path):
    rows = []
    with open(path) as f:
        reader = csv.DictReader(f)
        for row in reader:
            row["amount"] = float(row["amount"])
            rows.append(row)
    return rows


def totals_by_region(rows):
    totals = {}
    for row in rows:
        region = row["region"]
        totals[region] = totals.get(region, 0) + row["amount"]
    return totals


def main():
    rows = load_sales("sales.csv")
    totals = totals_by_region(rows)
    for region in sorted(totals):
        print(region, round(totals[region], 2))
    print("Total", round(sum(totals.values()), 2))


main()
