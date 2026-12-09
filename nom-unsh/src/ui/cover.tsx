import { View } from 'react-native';
import type { Book } from '../../../shared/reader';
import { useStyle, serif } from '../theme/theme';
import { Label } from './elements';

const editions = [
  { paper: '#f1eddf', ink: '#282725', motif: 'diamond' },
  { paper: '#cbdde8', ink: '#263d4d', motif: 'line' },
  { paper: '#e8ab72', ink: '#592819', motif: 'ring' },
  { paper: '#e5b4af', ink: '#582e32', motif: 'diamond' },
  { paper: '#bcd8c7', ink: '#263f32', motif: 'line' },
  { paper: '#efdeda', ink: '#943f3d', motif: 'ring' },
];
export function Cover({book,width,height=width*1.47,titleOnly=false}:{
  book:Pick<Book,'art'|'title'|'author'>;width:number;height?:number;
  /** Thumbnail variant (e.g. the payment order card): just the title, centred. */
  titleOnly?:boolean;
}) {
  const {p,t}=useStyle();
  const edition=editions[(book.art%editions.length+editions.length)%editions.length];
  const {paper,ink,motif}=edition;
  const fontSize=width*(titleOnly?0.14:0.12);
  if(titleOnly) return <View accessible={false} style={{width,height,backgroundColor:paper,borderRadius:4,
    overflow:'hidden',alignItems:'center',justifyContent:'center',paddingHorizontal:width*.09}}>
    <Label lines={3} style={{textAlign:'center',fontFamily:serif,fontSize,lineHeight:fontSize*1.25,
      color:ink,textTransform:'uppercase'}}>{book.title[p.lang]||t.untitled}</Label>
  </View>;
  return <View accessible={false} style={{width,height,backgroundColor:paper,borderRadius:4,
    overflow:'hidden',alignItems:'center',justifyContent:'space-between',paddingHorizontal:width*.09,paddingVertical:height*.09}}>
    <View style={{position:'absolute',left:width*.034,top:0,bottom:0,width:1,backgroundColor:ink,opacity:.1}}/>
    <View style={{width:width*.29,height:width*.29,alignItems:'center',justifyContent:'center'}}>
      {[1,.72,.42].map(scale=><View key={scale} style={{position:'absolute',width:width*.20*scale,
        height:width*(motif==='line'?.035:.20)*scale,borderColor:ink,borderWidth:0.8,
        borderRadius:motif==='ring'?width:0,transform:[{rotate:motif==='diamond'?'45deg':'0deg'}]}}/>)}
    </View>
    <Label lines={4} style={{textAlign:'center',fontFamily:serif,fontSize,lineHeight:fontSize*1.12,
      color:ink,textTransform:'uppercase',letterSpacing:width*.002}}>{book.title[p.lang]||t.untitled}</Label>
    <Label lines={2} style={{color:ink,fontSize:Math.max(7,width*.056),textAlign:'center',fontWeight:'600',
      letterSpacing:width*.006,textTransform:'uppercase'}}>{book.author[p.lang]}</Label>
  </View>;
}
