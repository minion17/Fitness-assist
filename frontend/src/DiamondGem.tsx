/** One authored, faceted brilliant-cut currency mark across all economy surfaces. */
export default function DiamondGem({size=24,className=''}:{size?:number;className?:string}) {
 return <img className={`diamond-gem ${className}`.trim()} src="/images/economy/diamond-nex.svg" width={size} height={size} alt="" aria-hidden="true" draggable={false}/>
}
