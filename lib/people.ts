// The fixed list. Nobody can be added from inside the app.
// Server only: never import this file from a component, or the names reach signed-out visitors.
export const PEOPLE = [
  "Mahek Gupta", "Svayam Shah", "Anjali Bhasme", "Kulashekar Mavudelli", "Jyotiraditya Patil", "Jinay",
  "Dev", "Siddhant", "Soham", "Praneetnath Tiwari", "Kaushal Kshirsagar", "Aashish Pandey",
  "Rutuja Ghodeswar", "Anushka Kalekar", "Aditi W.", "Netal", "Rachna", "Purva", "Shubhan Gupta",
  "Zerxes Daruvala", "Aadit Gawtade", "Devesh Ingale", "Tejas Bhangale", "Monojit",
].map((name, i) => ({ id: i + 1, name }));
