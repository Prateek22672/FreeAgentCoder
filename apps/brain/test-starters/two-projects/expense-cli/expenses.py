import json
import sys

FILE = "expenses.json"


def load():
    with open(FILE) as f:
        return json.load(f)


def save(expenses):
    with open(FILE, "w") as f:
        json.dump(expenses, f, indent=2)


def main():
    expenses = load()
    if len(sys.argv) == 3:
        expenses.append({"what": sys.argv[1], "amount": float(sys.argv[2])})
        save(expenses)
    for expense in expenses:
        print(expense["what"], expense["amount"])
    print("Total", round(sum(e["amount"] for e in expenses), 2))


main()
