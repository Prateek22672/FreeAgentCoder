const RECIPES = [
  { name: 'Lentil soup', minutes: 40, serves: 4 },
  { name: 'Tomato pasta', minutes: 25, serves: 2 },
  { name: 'Banana bread', minutes: 70, serves: 8 },
  { name: 'Vegetable curry', minutes: 45, serves: 4 },
  { name: 'Pancakes', minutes: 20, serves: 3 },
];

const list = document.getElementById('recipes');
for (const recipe of RECIPES) {
  const item = document.createElement('li');
  item.textContent = `${recipe.name}: ${recipe.minutes} minutes, serves ${recipe.serves}`;
  list.append(item);
}
