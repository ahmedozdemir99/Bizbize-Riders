export type VinvinPrevious={question:string;answer:string};
export const vinvinHistoryTurns=16;
export const vinvinHistoryCharacters=12000;
export const vinvinPriorQuestionLimit=300;
export const vinvinPriorAnswerLimit=3000;
export const vinvinRequestBytes=65536;
export const boundedVinvinText=(value:string,limit:number)=>Array.from(value.trim()).slice(0,limit).join('');
export const vinvinTurnSize=({question,answer}:VinvinPrevious)=>Array.from(question).length+Array.from(answer).length;

export function addVinvinTurn(previous:VinvinPrevious[],question:string,answer:string):VinvinPrevious[]{
 const turns=[...previous,{question:boundedVinvinText(question,vinvinPriorQuestionLimit),
  answer:boundedVinvinText(answer,vinvinPriorAnswerLimit)}].slice(-vinvinHistoryTurns);
 let size=turns.reduce((sum,turn)=>sum+vinvinTurnSize(turn),0);
 while(size>vinvinHistoryCharacters&&turns.length)size-=vinvinTurnSize(turns.shift()!);
 return turns;
}
