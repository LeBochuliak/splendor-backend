import createHttpError from 'http-errors';
import nextPlayer from '../constants/nextPlayer.js';
import { game }  from '../constants/game.js';
import findBoardCard from '../constants/findBoardCard.js';
import tokenColors from '../constants/tokenColors.js';
import findCard from '../constants/findCard.js';
import checkNobles from '../constants/checkNobles.js';

// TAKE TOKENS //

export const takeTokens = (req, res) => {
  let { playerId, tokens } = req.body;

  if (!game) {
    throw createHttpError(404, 'Game not found');
  }
  if (game.players.length <= 1) {
    throw createHttpError(404, 'Please add players');
  }
  if (!playerId) {
    throw createHttpError(404, 'Player not found');
  }
  const player = game.players.find((player) => player.id === playerId);

  if (!player) {
    throw createHttpError(404, 'Player not found');
  }
  if (game.currentPlayerId !== playerId) {
    throw createHttpError(400, 'This is not your turn');
  }
  if (!Array.isArray(tokens)) {
    throw createHttpError(400, 'Invalid type of gems');
  }
  if (tokens.length > 3) {
    throw createHttpError(400, 'Too many gems');
  }

  if (tokens.includes('gold')) {
    throw createHttpError(400, 'You cannot take gold gem');
  }

  const totalAvailableGems = Object.entries(game.tokens)
    .filter(([color]) => color !== 'gold')
    .reduce((acc, [, value]) => acc + value, 0);

  const totalAvailableColors = Object.entries(game.tokens)
    .filter(([color]) => color !== 'gold')
    .filter(([color, value]) => value > 0);


  if ((totalAvailableGems >= 1 && tokens.length === 0) || (totalAvailableGems >= 3 && totalAvailableColors.length >= 2 && tokens.length < 2) || (totalAvailableColors.length === 1 && tokens.length === 0)) {
    throw createHttpError(400, 'Please choose gems');
  }
  for (const token of tokens) {
    if (game.tokens[token] <= 0) {
      throw createHttpError(400, `Gem ${token} is not available`);
    }
    if (!tokenColors.includes(token)) {
      throw createHttpError(400, `Gem ${token} doesn't exist`);
    }
  }

  const uniqueTokens = [...new Set(tokens)];

  if (tokens.length === 2 && uniqueTokens.length === 2) {
   if (totalAvailableGems !== 2 && totalAvailableColors.length > 2) {
    throw createHttpError(400, 'Please choose third gem');
   }
  }

  if (tokens.length === 2 && uniqueTokens.length === 1) {
    if (game.tokens[tokens[0]] < 4) {
      throw createHttpError(400, 'Not enough gems of this colour');
    }
  }

  if (tokens.length === 3 && uniqueTokens.length === 2) {
   throw createHttpError(400, 'Please choose three different gems');
  }
   if (tokens.length === 1 && totalAvailableGems !== 1 && totalAvailableColors.length !== 1) {
    throw createHttpError(400, 'Please choose gems');
  }

  for (const token of tokens) {
    game.tokens[token]--;
    player.tokens[token]++;
    player.totalTokens++;
  }

  if (player.totalTokens <= 10) {
    nextPlayer(game);
  }

  res.status(200).json(game);
};

// RETURN TOKENS //

export const returnTokens = (req, res) => {
  let { playerId, tokens } = req.body;

  if (!game) {
    throw createHttpError(404, 'Game not found');
  }
  if (game.players.length <= 1) {
    throw createHttpError(404, 'Please add players');
  }
  if (!playerId) {
    throw createHttpError(404, 'Player not found');
  }

  const player = game.players.find((player) => player.id === playerId);

  if (!player) {
    throw createHttpError(404, 'Player not found');
  }
  if (game.currentPlayerId !== playerId) {
    throw createHttpError(400, 'This is not your turn');
  }
  if (!Array.isArray(tokens) || tokens.length === 0) {
    throw createHttpError(400, 'Invalid tokens');
  }

  if (player.totalTokens <= 10) {
    throw createHttpError(400, 'You do not need to return tokens');
  }

  const tokensToReturn = player.totalTokens - 10;

  if (tokens.length < tokensToReturn) {
    throw createHttpError(
      400,
      'You must return enough tokens to have at most 10',
    );
  }

  const tokensToProcess = tokens.slice(0, tokensToReturn);

  for (const token of tokensToProcess) {
    if (!(token in player.tokens) || player.tokens[token] <= 0) {
      throw createHttpError(400, 'Invalid token');
    }
  }

  for (const token of tokensToProcess) {
    game.tokens[token]++;
    player.tokens[token]--;
    player.totalTokens--;
  }

  if (player.totalTokens <= 10) {
    nextPlayer(game);
  }

  return res.status(200).json(game);
};

// BUY A CARD //

export const buyCard = (req, res) => {
  let { playerId, cardId } = req.body;

  if (!game) {
    throw createHttpError(404, 'Game not found');
  }
  if (game.players.length <= 1) {
    throw createHttpError(404, 'Please add players');
  }
  if (!playerId) {
    throw createHttpError(404, 'Player not found');
  }
  const player = game.players.find((player) => player.id === playerId);

  if (!cardId) {
    throw createHttpError(404, 'Card not found');
  }
  if (game.currentPlayerId !== playerId) {
    throw createHttpError(400, 'This is not your turn');
  }

  cardId = Number(cardId);

  const card = findCard(cardId, playerId);

  const tokensToPay = {};
  let goldNeeded = 0;

  for (const [color, price] of Object.entries(card[0].price)) {
    const discount = player.resources[color] ?? 0;
    const required = Math.max(0, price - discount);
    const available = player.tokens[color] ?? 0;

    tokensToPay[color] = Math.min(available, required);
    goldNeeded += required - tokensToPay[color];
  }

  if (goldNeeded > (player.tokens.gold ?? 0)) {
    throw createHttpError(400, 'You cannot afford this card.');
  }

  tokensToPay.gold = goldNeeded;

  for (const [color, amount] of Object.entries(tokensToPay)) {
    player.tokens[color] -= amount;
    player.totalTokens -= amount;
    game.tokens[color] += amount;
  }

  player.resources[card[0].resource]++;
  player.points += card[0].points;

  player.developmentCards.push(card[0]);

  if (card[1] === 'reserve') {
    player.reservedCards = player.reservedCards.filter(
      (boardCard) => boardCard.id !== card[0].id,
    );
  } else {
    const level = `level${card[0].level}`;
    game.cards[level].board = game.cards[level].board.filter(
      (boardCard) => boardCard.id !== card[0].id,
    );

    if (game.cards[level].board.length < 4) {
      const newCard = game.cards[level].deck.pop();

      if (newCard) {
        game.cards[level].board.push(newCard);
      }
    }
  }

  checkNobles(playerId);

  // check victory //

  if (player.points >= 15 && !game.finalRound) {
    game.finalRound = true;
    game.status = 'finished';
  }

  if (
    game.finalRound &&
    game.currentPlayerId === game.players[game.players.length - 1].id
  ) {
    const maxPoints = Math.max(...game.players.map((player) => player.points));

    const winners = game.players.filter(
      (player) => player.points === maxPoints,
    );

    if (winners.length === 1) {
      game.winner = winners[0];
    }
    if (winners.length > 1) {
      const minCards = Math.min(
        ...winners.map((player) => player.developmentCards.length),
      );
      const winner = game.players.filter(
        (player) => player.developmentCards.length === minCards,
      );
      game.winner = winner[0];
    }

    res.status(200).json({
      message: 'Game finished',
      game: game,
      winner: game.winner,
    });
  }

  nextPlayer(game);

  res.status(200).json({
      message: 'Game in progress',
      game: game,
      winner: null,
    });
};

// RESERVE A CARD //

export const reserveBoardCard = (req, res) => {
  let { playerId, cardId } = req.body;

  if (!game) {
    throw createHttpError(404, 'Game not found');
  }
  if (!playerId) {
    throw createHttpError(404, 'Player not found');
  }

  if (!cardId) {
    throw createHttpError(404, 'Card not found');
  }

  if (game.currentPlayerId !== playerId) {
    throw createHttpError(400, 'This is not your turn');
  }

  cardId = Number(cardId);

  const player = game.players.find((player) => player.id === playerId);

  if (!player) {
    throw createHttpError(404, 'Player not found');
  }

  if (player.reservedCards.length >= 3) {
    throw createHttpError(400, "You can't reserve more than 3 cards");
  }

  const boardCard = findBoardCard(cardId);

  if (!boardCard) {
    throw createHttpError(404, 'Card not found');
  }

  player.reservedCards.push(boardCard);

  if (game.tokens.gold > 0) {
    player.tokens.gold++;
    game.tokens.gold--;
    player.totalTokens++;
  }

  const level = `level${boardCard.level}`;

  game.cards[level].board = game.cards[level].board.filter(
    (card) => card.id !== cardId,
  );

  if (game.cards[level].board.length < 4) {
    const newCard = game.cards[level].deck.pop();

    if (newCard) {
      game.cards[level].board.push(newCard);
    }
  }

  if (player.totalTokens <= 10) {
    nextPlayer(game);
  }

  res.status(200).json(game);
};

export const reserveDeckCard = (req, res) => {
  const { playerId, level } = req.body;

  if (!game) {
    throw createHttpError(404, 'Game not found');
  }
  if (!playerId) {
    throw createHttpError(404, 'Player not found');
  }
  if (!level) {
    throw createHttpError(404, 'Level not found');
  }
  if (game.currentPlayerId !== playerId) {
    throw createHttpError(400, 'This is not your turn');
  }

  const player = game.players.find((player) => player.id === playerId);

  if (!player) {
    throw createHttpError(404, 'Player not found');
  }

  if (player.reservedCards.length >= 3) {
    throw createHttpError(400, "You can't reserve more than 3 cards");
  }

  const deckCard = game.cards[level].deck[0];

  player.reservedCards.push(deckCard);

  if (!deckCard) {
    throw createHttpError(404, 'Card not found');
  }

  if (game.tokens.gold > 0) {
    player.tokens.gold++;
    game.tokens.gold--;
    player.totalTokens++;
  }

  game.cards[level].deck = game.cards[level].deck.filter(
    (card) => card.id !== deckCard.id,
  );

  if (game.cards[level].deck.length <= 0) {
    throw createHttpError(400, 'There are no cards available for reservation');
  }

  if (player.totalTokens <= 10) {
    nextPlayer(game);
  }

  res.status(200).json(game);
};

export const nextPlayerAction = (req, res) => {

  nextPlayer(game);

  res.status(200).json(game);
};
